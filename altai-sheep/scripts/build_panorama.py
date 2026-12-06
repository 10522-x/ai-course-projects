"""
Build seamless 360-degree multi-plane Studio Ghibli Altai panorama (3552 x 768)
from 3 audited 1376x768 hand-painted panels:
  - Panel 0 (P1): assets/meadow_bg.jpg     (Lone Oak Sunlit Meadow)
  - Panel 1 (P2): assets/meadow_valley.jpg (Turquoise Creek & Pine Valley)
  - Panel 2 (P3): assets/meadow_yurt.jpg   (Horizontally flipped Kazakh Yurts & Wildflowers)

V2 Cinema-Grade Pipeline:
  1. 6-level Circular Burt-Adelson Multi-Band Stitching with crisp 32px Level-0 seam ramp
     (zero cloud double-exposure ghosting + wide 192px low-frequency tone blending).
  2. Color-decontaminated foreground meadow + oak + pine + birch + yurt matte (pano_meadow.png).
  3. Zero-Telea Donor-Transplanted 360-deg Sky & Distant Altai Snow Peaks backdrop (pano_backdrop.jpg):
     - Clean hand-painted sky/clouds/snow-peaks from unobstructed spans are Laplacian-blended
       behind the removed Lone Oak and Pine Grove (zero smear, zero ghost silhouettes).
     - Below the distant mountain foothill line, all foreground grass is strictly stripped and
       replaced with horizontally-smoothed misty alpine valley haze (zero green ribbons / zero barcodes).
"""
import json
import os
import cv2
import numpy as np
from scipy.ndimage import median_filter
from PIL import Image

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS_DIR = os.path.join(BASE_DIR, "assets")
DEBUG_DIR = os.path.join(BASE_DIR, "scripts", "debug_verify")
os.makedirs(DEBUG_DIR, exist_ok=True)

PANEL_W = 1376
PANEL_H = 768
OVERLAP = 192
STEP = PANEL_W - OVERLAP        # 1184
PANO_W = STEP * 3               # 3552
PANO_H = PANEL_H                # 768


def smoothstep(edge0, edge1, x):
    d = np.asarray(edge1, dtype=np.float32) - np.asarray(edge0, dtype=np.float32)
    denom = np.where(np.abs(d) < 1e-6, np.where(d >= 0, 1e-6, -1e-6), d)
    t = np.clip((x - edge0) / denom, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def panel_x_to_pano_px(panel_idx, norm_x):
    return (panel_idx * STEP + norm_x * PANEL_W - OVERLAP * 0.5) % PANO_W


def panel_x_to_world_u(panel_idx, norm_x):
    return panel_x_to_pano_px(panel_idx, norm_x) / PANO_W


def warp_vertical_edges(img, shift_left_px, shift_right_px, taper_px=290):
    H, W = img.shape[:2]
    xs = np.arange(W, dtype=np.float32)
    ys = np.arange(H, dtype=np.float32)

    w_left = smoothstep(taper_px, 0.0, xs)
    w_right = smoothstep(W - 1 - taper_px, W - 1, xs)
    col_shift = shift_left_px * w_left + shift_right_px * w_right

    yn = ys / (H - 1)
    y_env = np.maximum(0.0, np.sin(np.pi * np.clip(yn, 0.0, 1.0))) ** 1.15

    map_x = np.broadcast_to(xs[None, :], (H, W)).astype(np.float32)
    map_y = np.clip(ys[:, None] - y_env[:, None] * col_shift[None, :], 0.0, H - 1.0).astype(np.float32)
    return cv2.remap(img, map_x, map_y, interpolation=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def circular_blur(arr, ksize, sigma):
    pad = max(ksize, 16)
    padded = np.concatenate([arr[:, -pad:], arr, arr[:, :pad]], axis=1)
    blurred = cv2.GaussianBlur(padded, (ksize | 1, ksize | 1), sigma, borderType=cv2.BORDER_REPLICATE)
    return blurred[:, pad:-pad]


def circular_blur_sep(arr, sigma_x, sigma_y):
    """Separable circular horizontal Gaussian blur + edge-replicated vertical blur."""
    kx = max(3, int(round(sigma_x * 6)) | 1)
    ky = max(3, int(round(sigma_y * 6)) | 1)
    pad = min(arr.shape[1] // 2, kx)
    padded = np.concatenate([arr[:, -pad:], arr, arr[:, :pad]], axis=1)
    blurred = cv2.GaussianBlur(padded, (kx, ky), sigmaX=sigma_x, sigmaY=sigma_y, borderType=cv2.BORDER_REPLICATE)
    return blurred[:, pad:-pad]


def circular_pyr_down(img):
    H, W = img.shape[:2]
    pad = 16
    padded = np.concatenate([img[:, -pad:], img, img[:, :pad]], axis=1)
    down = cv2.pyrDown(padded)
    p2 = pad // 2
    return down[:, p2:p2 + (W // 2)]


def circular_pyr_up(img, target_w, target_h):
    pad = 16
    padded = np.concatenate([img[:, -pad:], img, img[:, :pad]], axis=1)
    up = cv2.pyrUp(padded)
    p2 = pad * 2
    return up[:target_h, p2:p2 + target_w]


def laplacian_blend_circular(img_a, img_b, mask_b, levels=5):
    """Blend two full-size circular float32 images using mask_b in [0, 1] via Laplacian pyramid."""
    gp_a = [img_a.astype(np.float32)]
    gp_b = [img_b.astype(np.float32)]
    gp_m = [mask_b.astype(np.float32)]
    for _ in range(levels):
        gp_a.append(circular_pyr_down(gp_a[-1]))
        gp_b.append(circular_pyr_down(gp_b[-1]))
        gp_m.append(circular_pyr_down(gp_m[-1]))

    lp_a, lp_b = [], []
    for lv in range(levels):
        th, tw = gp_a[lv].shape[:2]
        lp_a.append(gp_a[lv] - circular_pyr_up(gp_a[lv + 1], tw, th))
        lp_b.append(gp_b[lv] - circular_pyr_up(gp_b[lv + 1], tw, th))
    lp_a.append(gp_a[levels])
    lp_b.append(gp_b[levels])

    blended = []
    for lv in range(levels + 1):
        m = np.clip(gp_m[lv], 0.0, 1.0)[:, :, None]
        blended.append(lp_a[lv] * (1.0 - m) + lp_b[lv] * m)

    out = blended[levels]
    for lv in range(levels - 1, -1, -1):
        th, tw = blended[lv].shape[:2]
        out = circular_pyr_up(out, tw, th) + blended[lv]
    return np.clip(out, 0.0, 255.0)


def multiband_circular_stitch(panels, overlap=OVERLAP, levels=5):
    """
    2D Height-Adaptive Curved 5-level Burt-Adelson Multi-Band Stitch:
    - Meadow (y >= 0.47*H): wide 184px smooth ramp for invisible rolling hills.
    - Sky (y < 0.47*H): moderate 116px ramp with a gentle organic vertical S-curve
      (±22px) so there is zero straight vertical crease and minimal cloud overlap.
    """
    H, PW, C = panels[0].shape
    step = PW - overlap
    W = step * len(panels)

    canvases = []
    weights = []
    half_ov = overlap * 0.5
    ys = np.arange(H, dtype=np.float32)
    px = np.arange(PW, dtype=np.float32)[None, :]

    # Height-adaptive ramp half-width: 58px in sky -> 92px in meadow
    is_meadow = smoothstep(0.42 * H, 0.52 * H, ys)
    half_w_y = (58.0 * (1.0 - is_meadow) + 92.0 * is_meadow)[:, None]
    # Gentle organic S-curve offset on the seam center in sky, fading to 0 in meadow
    seam_curve = (22.0 * np.sin(ys * 0.014) * (1.0 - is_meadow * 0.6))[:, None]

    for k, panel in enumerate(panels):
        canvas = np.zeros((H, W, C), dtype=np.float32)
        weight = np.zeros((H, W), dtype=np.float32)
        start = int(k * step - overlap // 2)

        c_left = half_ov + seam_curve
        c_right = (PW - half_ov) + seam_curve
        w_left = smoothstep(c_left - half_w_y, c_left + half_w_y, px)
        w_right = smoothstep(c_right + half_w_y, c_right - half_w_y, px)
        w2d = np.minimum(w_left, w_right)

        for i in range(PW):
            dst_x = (start + i) % W
            canvas[:, dst_x, :] = panel[:, i, :]
            weight[:, dst_x] = w2d[:, i]

        # Fill uncovered columns of this panel canvas with nearest panel border so coarse pyramids never pull black
        filled = np.zeros(W, dtype=bool)
        for i in range(PW):
            filled[(start + i) % W] = True
        left_edge_col = panel[:, 0, :]
        right_edge_col = panel[:, PW - 1, :]
        for x in range(W):
            if not filled[x]:
                d_left = min((x - start) % W, (start - x) % W)
                end_x = (start + PW - 1) % W
                d_right = min((x - end_x) % W, (end_x - x) % W)
                canvas[:, x, :] = left_edge_col if d_left < d_right else right_edge_col

        canvases.append(canvas)
        weights.append(weight)

    w_sum = np.maximum(1e-6, sum(weights))
    weights = [w / w_sum for w in weights]

    l_pyrs = []
    w_pyrs = []
    for canvas, weight in zip(canvases, weights):
        gp_c = [canvas]
        gp_w = [weight]
        for _ in range(levels):
            gp_c.append(circular_pyr_down(gp_c[-1]))
            gp_w.append(circular_pyr_down(gp_w[-1]))
        lp_c = []
        for lv in range(levels):
            th, tw = gp_c[lv].shape[:2]
            lp_c.append(gp_c[lv] - circular_pyr_up(gp_c[lv + 1], tw, th))
        lp_c.append(gp_c[levels])
        l_pyrs.append(lp_c)
        w_pyrs.append(gp_w)

    blended_pyr = []
    for lv in range(levels + 1):
        acc = np.zeros_like(l_pyrs[0][lv])
        w_tot = np.zeros_like(w_pyrs[0][lv])
        for k in range(len(panels)):
            wk = np.clip(w_pyrs[k][lv], 0.0, 1.0)
            acc += l_pyrs[k][lv] * wk[:, :, None]
            w_tot += wk
        acc /= np.maximum(1e-6, w_tot)[:, :, None]
        blended_pyr.append(acc)

    out = blended_pyr[levels]
    for lv in range(levels - 1, -1, -1):
        th, tw = blended_pyr[lv].shape[:2]
        out = circular_pyr_up(out, tw, th) + blended_pyr[lv]

    return np.clip(out, 0.0, 255.0).astype(np.uint8)


def decontaminate_foreground(rgb_f, alpha):
    """Push-pull solid foreground RGB outward into semi-transparent leaf edges (zero sky halos)."""
    solid = (alpha > 0.96).astype(np.float32)
    cur_rgb = rgb_f * solid[:, :, None]
    cur_w = solid.copy()
    for ksize, sig in [(5, 1.5), (9, 3.0), (15, 5.0), (23, 8.0)]:
        b_rgb = circular_blur(cur_rgb, ksize, sig)
        b_w = circular_blur(cur_w, ksize, sig)
        est = b_rgb / np.maximum(1e-5, b_w)[:, :, None]
        fill_mask = (cur_w < 0.5) & (b_w > 1e-4)
        cur_rgb[fill_mask] = est[fill_mask]
        cur_w[fill_mask] = 1.0

    edge_mix = smoothstep(0.96, 0.55, alpha)
    out_rgb = rgb_f * (1.0 - edge_mix[:, :, None]) + cur_rgb * edge_mix[:, :, None]
    return np.clip(out_rgb, 0.0, 255.0)


def build_circular_horizon(pano_rgb):
    H, W, _ = pano_rgb.shape
    arr = pano_rgb.astype(np.float32)
    R, G, B = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    anchors = []
    p1_ridge = [(0.00, 0.495), (0.12, 0.515), (0.24, 0.560), (0.38, 0.610),
                (0.49, 0.655), (0.64, 0.625), (0.80, 0.580), (0.94, 0.615)]
    for x, y in p1_ridge:
        anchors.append((panel_x_to_pano_px(0, x), y * H))

    p2_ridge = [(0.06, 0.585), (0.18, 0.605), (0.34, 0.650), (0.50, 0.675),
                (0.66, 0.665), (0.82, 0.625), (0.94, 0.585)]
    for x, y in p2_ridge:
        anchors.append((panel_x_to_pano_px(1, x), y * H))

    p3_orig_ridge = [(0.05, 0.490), (0.18, 0.530), (0.32, 0.585), (0.46, 0.595),
                     (0.58, 0.585), (0.70, 0.560), (0.84, 0.565), (0.95, 0.568)]
    for xo, y in p3_orig_ridge:
        anchors.append((panel_x_to_pano_px(2, 1.0 - xo), y * H))

    anchors.sort(key=lambda t: t[0])
    ax = np.array([a[0] for a in anchors], dtype=np.float32)
    ay = np.array([a[1] for a in anchors], dtype=np.float32)
    ax_ext = np.concatenate([ax - W, ax, ax + W])
    ay_ext = np.concatenate([ay, ay, ay])
    xs = np.arange(W, dtype=np.float32)
    guide_y = np.interp(xs, ax_ext, ay_ext)

    greenness = (G - B) + 0.35 * (G - R)
    refined_y = guide_y.copy()
    for x in range(W):
        gy = int(guide_y[x])
        y0 = max(int(H * 0.44), gy - 32)
        y1 = min(int(H * 0.72), gy + 32)
        col_g = greenness[y0:y1, x]
        hits = np.where(col_g > 16.0)[0]
        if len(hits) >= 4:
            refined_y[x] = y0 + hits[0]

    pad = 64
    ry_p = np.concatenate([refined_y[-pad:], refined_y, refined_y[:pad]])
    ry_p = median_filter(ry_p.astype(np.float32), size=15)
    ry_p = cv2.GaussianBlur(ry_p.reshape(1, -1), (25, 1), 6.0).ravel()
    return ry_p[pad:-pad]


def build_clean_sky_mountain_backdrop(pano_full, ridge_y, oak_box, pine_box):
    """
    Build a 100% pure, halo-free, zero-Telea-smear, zero-barcode 360-deg Sky + Snow Mountain backdrop!
    Strategy:
      1. Identify the two tree-occluded sky/mountain spans (Lone Oak & Pine Grove) and
         also the low-ridge spans where foreground hills sit above y=0.55.
      2. First build a completely clean 100% grass-free atmospheric distant valley haze base below
         the mountain foothills (horizontally smoothed, cool alpine blue-teal, zero green contamination!).
      3. Replace the Lone Oak span and Pine Grove span using clean unobstructed hand-painted
         sky + cumulus clouds + snowcapped Altai mountain donor strips from Panel 3 & Panel 1-right,
         blended seamlessly via 5-level Laplacian Pyramid Blending!
    """
    H, W, _ = pano_full.shape
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

    # First, create a "clean mountain base" by stripping ALL green meadow strictly ABOVE grass!
    # Look at any column x: scan upward from ridge_y[x] until we clear any green grass / dark tree fringe
    arr = pano_full.astype(np.float32)
    R, G, B = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Strict green/earth detector (anything greener than misty blue mountain haze)
    is_green_land = ((G - B) > 6.0) | ((G > 85) & (B < 105)) | (yy >= ridge_y[None, :] - 10.0)

    # Compute per-column safe_mtn_y: highest row (above ridge_y - 12) where cool mountain/sky ends
    safe_y = np.zeros(W, dtype=np.float32)
    for x in range(W):
        ry = int(np.clip(ridge_y[x] - 12, int(H * 0.44), int(H * 0.68)))
        # Walk upward up to 42px if green ridge pixels still exist right at ry
        y_top = ry
        while y_top > int(H * 0.44) and is_green_land[y_top, x]:
            y_top -= 1
        safe_y[x] = float(y_top - 4)

    # Extra safety lift over Pine Grove base (so dark pine bases never leak into haze color!)
    px0, px1 = pine_box
    in_pine = (np.arange(W) >= px0 - 30) & (np.arange(W) <= px1 + 30)
    safe_y[in_pine] = np.minimum(safe_y[in_pine], H * 0.43)
    ox0, ox1 = oak_box
    in_oak = (np.arange(W) >= ox0 - 30) & (np.arange(W) <= ox1 + 30)
    safe_y[in_oak] = np.minimum(safe_y[in_oak], H * 0.44)

    # Smooth safe_y gently circularly
    pad = 48
    sy_p = np.concatenate([safe_y[-pad:], safe_y, safe_y[:pad]])
    sy_p = cv2.GaussianBlur(sy_p.reshape(1, -1), (31, 1), 8.0).ravel()
    safe_y = sy_p[pad:-pad]

    # 1. Start from pano_full and IMMEDIATELY transplant clean donor sky+clouds+snow-mountains
    #    over the Lone Oak occlusion zone AND the Pine Grove occlusion zone!
    #    Let's pick two super-clean, completely unobstructed hand-painted donors from pano_full itself:
    #      - Donor A (for behind Lone Oak, width ~460px):
    #        Take clean Panel 3 flipped sky+clouds+snow-peaks (x in [2500..3080], horizontally flipped so clouds feel fresh!)
    #      - Donor B (for behind Pine Grove, width ~620px):
    #        Take clean Panel 1-right + Panel 3-right snow-peaks & sky (x in [2860..3500], horizontally flipped!)
    work = arr.copy()

    def transplant_donor(target_img, dst_x0, dst_x1, donor_src_x0, y_top_frac, y_bottom_frac, flip_x=True, y_shift_px=0):
        span = int(dst_x1 - dst_x0)
        src_xs = (np.arange(span) + int(donor_src_x0)) % W
        if flip_x:
            src_xs = src_xs[::-1]
        patch = arr[:, src_xs, :].copy()
        if y_shift_px != 0:
            M = np.float32([[1, 0, 0], [0, 1, y_shift_px]])
            patch = cv2.warpAffine(patch, M, (span, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

        donor_canvas = target_img.copy()
        dst_xs = (np.arange(span) + int(dst_x0)) % W
        donor_canvas[:, dst_xs, :] = patch

        center = (dst_x0 + dst_x1) * 0.5
        half_w = span * 0.5
        dx = np.abs(((xx - center + W * 0.5) % W) - W * 0.5)
        mx = smoothstep(half_w - 14.0, half_w - 86.0, dx)
        my_top = smoothstep(y_top_frac * H - 24.0, y_top_frac * H + 30.0, yy) if y_top_frac > 0.01 else np.ones_like(yy)
        my_bot = smoothstep(y_bottom_frac * H + 12.0, y_bottom_frac * H - 38.0, yy)
        mask = mx * my_top * my_bot

        return laplacian_blend_circular(target_img, donor_canvas, mask, levels=5)

    # V5: Extend Donor A to y_bottom_frac=0.68 and wider left (-95px) to completely replace
    # the dappled Lone Oak ground shadow with clean shadow-free sunlit hillside from P3f!
    work = transplant_donor(
        work,
        dst_x0=int(ox0 - 95),
        dst_x1=int(ox1 + 55),
        donor_src_x0=2960,
        y_top_frac=0.14,
        y_bottom_frac=0.68,
        flip_x=True,
        y_shift_px=0,
    )

    # Transplant clean hand-painted snow peaks & foothills behind Panel 1 Spruce/Pine Grove
    work = transplant_donor(
        work,
        dst_x0=int(px0 - 48),
        dst_x1=int(px1 + 52),
        donor_src_x0=530,
        y_top_frac=0.37,
        y_bottom_frac=0.62,
        flip_x=True,
        y_shift_px=12,
    )

    # V5: Lightly replace blurred birch silhouette behind P3f birches (pano x ~ 2630..2820)
    work = transplant_donor(
        work,
        dst_x0=2615,
        dst_x1=2835,
        donor_src_x0=2380,
        y_top_frac=0.52,
        y_bottom_frac=0.68,
        flip_x=False,
        y_shift_px=0,
    )

    # 2. Strictly strip TRUE GREEN vegetation below the full snowcapped Altai peaks
    #    (Require G > R - 6 & R < 185 so warm sunlit peach sky/clouds NEVER trigger green!)
    wR, wG, wB = work[:, :, 0], work[:, :, 1], work[:, :, 2]
    work_green = ((wG - wB) > 22.0) & (wG > wR - 6.0) & (wR < 185.0)
    mtn_cut = np.zeros(W, dtype=np.float32)
    for x in range(W):
        y_start = int(H * 0.52)
        y_max = int(min(ridge_y[x] - 6, H * 0.64))
        col_g = work_green[y_start:max(y_start + 1, y_max), x]
        hits = np.where(col_g)[0]
        if len(hits) >= 4:
            mtn_cut[x] = float(y_start + hits[0] - 4)
        else:
            mtn_cut[x] = float(max(y_start, y_max - 2))
        # Preserve full snow peaks whenever actual meadow ridge sits below y=0.56
        if ridge_y[x] > H * 0.56:
            mtn_cut[x] = max(mtn_cut[x], H * 0.545)
        # V4: keep ALL hand-painted distant foothills/valleys right down to just above the meadow ridge
        mtn_cut[x] = max(mtn_cut[x], ridge_y[x] - 14.0)

    # Wide circular smoothing on mtn_cut, then clamp strictly <= ridge_y - 10 so bright left hill crest never leaks!
    mc_p = np.concatenate([mtn_cut[-128:], mtn_cut, mtn_cut[:128]])
    mc_p = median_filter(mc_p.astype(np.float32), size=25)
    mc_p = cv2.GaussianBlur(mc_p.reshape(1, -1), (95, 1), 24.0).ravel()
    mtn_cut = np.minimum(mc_p[128:-128], ridge_y - 10.0)

    # Sample cool misty mountain foothill RGB strictly 10..26px ABOVE mtn_cut, clamping out any green tint!
    foothill_col = np.zeros((W, 3), dtype=np.float32)
    for x in range(W):
        yc = int(np.clip(mtn_cut[x], 30, H - 10))
        strip = work[max(0, yc - 24):max(1, yc - 6), x, :]
        # Keep cool pixels (B >= G - 6) to guarantee zero green bleed
        cool = strip[strip[:, 2] >= strip[:, 1] - 6.0]
        if len(cool) >= 3:
            c = np.median(cool, axis=0)
        else:
            c = np.array([138.0, 174.0, 206.0], dtype=np.float32)
        # Guarantee misty alpine blue-teal (never greenish!)
        c[1] = min(c[1], c[2] - 4.0)
        c[0] = min(c[0], c[1] - 6.0)
        foothill_col[x] = c

    # Smooth foothill_col strongly along X (sigma=95px!) so there can NEVER be vertical barcode stripes!
    fc_p = np.concatenate([foothill_col[-256:], foothill_col, foothill_col[:256]], axis=0)
    fc_p = cv2.GaussianBlur(fc_p[:, None, :], (1, 181), sigmaX=0, sigmaY=55.0)[:, 0, :]
    foothill_col = fc_p[256:-256]

    # Synthesize a gorgeous, atmospheric distant misty Altai valley haze sheet below mtn_cut:
    # Transitions softly from foothill_col down into soft misty blue-slate distant valley [108, 152, 184]
    # with subtle painterly low-frequency horizontal atmospheric waves (zero vertical streaks!)
    deep_haze = np.array([104.0, 148.0, 178.0], dtype=np.float32)
    dy_below = np.maximum(0.0, yy - mtn_cut[None, :])
    haze_t = smoothstep(0.0, 140.0, dy_below)
    # Subtle atmospheric undulating distant ridge bands (purely smooth horizontal waves, zero stripes)
    wave_mist = (
        np.sin(xx * (2.0 * np.pi * 5.0 / W) + yy * 0.012) * 4.5 +
        np.cos(xx * (2.0 * np.pi * 11.0 / W) - yy * 0.018) * 3.0
    )
    haze_sheet = (
        foothill_col[None, :, :] * (1.0 - haze_t[:, :, None]) +
        deep_haze[None, None, :] * haze_t[:, :, None] +
        wave_mist[:, :, None] * np.array([0.6, 0.8, 1.0], dtype=np.float32)[None, None, :]
    )

    # V5 aerial-perspective land fill: softer blur (10, 4.5) & slightly richer aerial haze
    # so distant valley hills read naturally without crisp duplicate grass/shadow details.
    land_soft = circular_blur_sep(work, 10.0, 4.5)
    land_lum = (0.299 * land_soft[:, :, 0] + 0.587 * land_soft[:, :, 1] + 0.114 * land_soft[:, :, 2])[:, :, None]
    land_desat = land_soft * 0.52 + land_lum * 0.48
    aerial = smoothstep(0.0, 180.0, dy_below)[:, :, None] * 0.28 + 0.48
    land_fill = land_desat * (1.0 - aerial) + haze_sheet * aerial

    # Smoothly transition from real painted distant hills into the misty aerial land fill
    below_blend = smoothstep(mtn_cut[None, :] - 10.0, mtn_cut[None, :] + 26.0, yy)
    backdrop_final = work * (1.0 - below_blend[:, :, None]) + land_fill * below_blend[:, :, None]

    return np.clip(backdrop_final, 0.0, 255.0).astype(np.uint8)


def main():
    print("Loading 3 audited Studio Ghibli Altai panels...")
    p1 = np.array(Image.open(os.path.join(ASSETS_DIR, "meadow_bg.jpg")).convert("RGB"), dtype=np.float32)
    p2 = np.array(Image.open(os.path.join(ASSETS_DIR, "meadow_valley.jpg")).convert("RGB"), dtype=np.float32)
    p3_raw = np.array(Image.open(os.path.join(ASSETS_DIR, "meadow_yurt.jpg")).convert("RGB"), dtype=np.float32)
    p3 = p3_raw[:, ::-1, :].copy()

    # Subtle exposure match on P2 (-4.5% gentle balance)
    p2 = np.clip(p2 * np.array([0.945, 0.955, 0.970], dtype=np.float32), 0.0, 255.0)

    print("Aligning edge horizons gently across circular boundaries...")
    p1_w = warp_vertical_edges(p1, shift_left_px=-4.0, shift_right_px=-20.0, taper_px=290)
    p2_w = warp_vertical_edges(p2, shift_left_px=+21.0, shift_right_px=-8.0, taper_px=290)
    p3_w = warp_vertical_edges(p3, shift_left_px=+8.0, shift_right_px=+4.0, taper_px=290)

    print(f"Stitching {PANO_W}x{PANO_H} 360-deg panorama via height-adaptive 5-level Burt-Adelson Pyramid...")
    pano_full = multiband_circular_stitch([p1_w, p2_w, p3_w], overlap=OVERLAP, levels=5)
    Image.fromarray(pano_full).save(os.path.join(DEBUG_DIR, "01_stitched_full.jpg"), quality=92)

    print("Building halo-free foreground meadow + trees + creek + yurts layer...")
    H, W = PANO_H, PANO_W
    ridge_y = build_circular_horizon(pano_full)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

    meadow_alpha = smoothstep(ridge_y[None, :] - 3.5, ridge_y[None, :] + 3.5, yy)

    yurt_x0 = panel_x_to_pano_px(2, 0.365)
    yurt_x1 = panel_x_to_pano_px(2, 0.488)
    yurt_box = (xx >= yurt_x0) & (xx <= yurt_x1) & (yy >= 0.605 * H) & (yy <= 0.70 * H)
    birch_x0 = panel_x_to_pano_px(2, 0.272)
    birch_x1 = panel_x_to_pano_px(2, 0.390)

    rgb_f = pano_full.astype(np.float32)
    R, G, B = rgb_f[:, :, 0], rgb_f[:, :, 1], rgb_f[:, :, 2]
    lum = 0.299 * R + 0.587 * G + 0.114 * B

    is_sky_blue = smoothstep(145.0, 195.0, B) * smoothstep(22.0, -5.0, G - B)
    is_bright_cloud = smoothstep(168.0, 212.0, lum) * smoothstep(26.0, 2.0, G - B)
    sky_prob = np.clip(np.maximum(is_sky_blue, is_bright_cloud), 0.0, 1.0)
    foliage_raw = 1.0 - sky_prob
    dark_foliage = smoothstep(138.0, 95.0, lum) * smoothstep(140.0, 105.0, B)
    foliage_alpha = np.clip(np.maximum(foliage_raw, dark_foliage), 0.0, 1.0)

    oak_x0 = panel_x_to_pano_px(0, 0.135)
    oak_x1 = panel_x_to_pano_px(0, 0.405)
    oak_roi = (
        smoothstep(oak_x0 - 10, oak_x0 + 18, xx) *
        smoothstep(oak_x1 + 10, oak_x1 - 18, xx) *
        smoothstep(0.185 * H, 0.220 * H, yy) *
        smoothstep(0.660 * H, 0.580 * H, yy)
    )

    pine_x0 = panel_x_to_pano_px(1, 0.175)
    pine_x1 = panel_x_to_pano_px(1, 0.565)
    # V5: Step pine_roi ceiling down past x_p2=0.44 to permanently eliminate the 18px mountain-shadow speck
    pine_top = H * (0.425 + 0.135 * smoothstep(panel_x_to_pano_px(1, 0.435), panel_x_to_pano_px(1, 0.455), xx))
    pine_roi = (
        smoothstep(pine_x0 - 10, pine_x0 + 16, xx) *
        smoothstep(pine_x1 + 10, pine_x1 - 16, xx) *
        smoothstep(pine_top, pine_top + 18.0, yy) *
        smoothstep(0.730 * H, 0.660 * H, yy)
    )

    birch_roi = (
        smoothstep(birch_x0 - 8, birch_x0 + 12, xx) *
        smoothstep(birch_x1 + 8, birch_x1 - 12, xx) *
        smoothstep(0.548 * H, 0.568 * H, yy) *
        smoothstep(0.680 * H, 0.635 * H, yy)
    )

    # Suppress cool blue distant-mountain shadows inside pine_roi so no floating dark speck leaks
    pine_green_gate = smoothstep(-6.0, 12.0, G - B)
    pine_matte = foliage_alpha * pine_roi * pine_green_gate
    other_tree_matte = foliage_alpha * np.clip(oak_roi + birch_roi, 0.0, 1.0)
    tree_matte = smoothstep(0.22, 0.78, np.maximum(other_tree_matte, pine_matte))

    combined_alpha = np.clip(np.maximum(meadow_alpha, tree_matte), 0.0, 1.0)
    combined_alpha = np.where(yurt_box, np.maximum(combined_alpha, 1.0), combined_alpha)

    # Remove any isolated floating dark alpha specks (< 180px disconnected islands)
    bin_mask = (combined_alpha > 0.15).astype(np.uint8)
    num_lbl, labels, stats, _ = cv2.connectedComponentsWithStats(bin_mask, connectivity=8)
    keep_islands = np.ones((H, W), dtype=np.float32)
    for lbl in range(1, num_lbl):
        if stats[lbl, cv2.CC_STAT_AREA] < 180:
            keep_islands[labels == lbl] = 0.0
    combined_alpha *= keep_islands
    combined_alpha = circular_blur(combined_alpha, 3, 0.75)

    meadow_rgb_clean = decontaminate_foreground(rgb_f, combined_alpha)
    meadow_rgba = np.dstack([
        meadow_rgb_clean.astype(np.uint8),
        np.clip(combined_alpha * 255.0, 0, 255).astype(np.uint8)
    ])
    Image.fromarray(meadow_rgba, mode="RGBA").save(os.path.join(ASSETS_DIR, "pano_meadow.png"), optimize=True)

    print("Synthesizing donor-transplanted 360-deg Sky & Snow Mountain backdrop (zero Telea smear)...")
    backdrop_final = build_clean_sky_mountain_backdrop(
        pano_full, ridge_y,
        oak_box=(oak_x0, oak_x1),
        pine_box=(pine_x0, pine_x1),
    )
    Image.fromarray(backdrop_final).save(os.path.join(ASSETS_DIR, "pano_backdrop.jpg"), quality=92, optimize=True)

    print("Generating 4-channel seamless WebGL control mask pano_mask.png...")
    grass_w = smoothstep(ridge_y[None, :] - 2.0, ridge_y[None, :] + 36.0, yy)

    creek_pts_p2 = [
        (0.25, 0.842, 0.008),
        (0.31, 0.827, 0.015),
        (0.37, 0.808, 0.020),
        (0.44, 0.786, 0.019),
        (0.52, 0.774, 0.014),
        (0.61, 0.745, 0.013),
        (0.56, 0.724, 0.009),
        (0.64, 0.698, 0.007),
        (0.66, 0.678, 0.006),
    ]
    creek_mask = np.zeros((H, W), dtype=np.float32)
    creek_world_pts = []
    for x_p2, y_p2, hw_y in creek_pts_p2:
        px = panel_x_to_pano_px(1, x_p2)
        creek_world_pts.append([round(px / W, 5), round(y_p2, 4), round(hw_y, 4)])

    for i in range(len(creek_pts_p2) - 1):
        x0 = panel_x_to_pano_px(1, creek_pts_p2[i][0])
        y0 = creek_pts_p2[i][1] * H
        r0 = creek_pts_p2[i][2] * H
        x1 = panel_x_to_pano_px(1, creek_pts_p2[i + 1][0])
        y1 = creek_pts_p2[i + 1][1] * H
        r1 = creek_pts_p2[i + 1][2] * H
        for s in range(25):
            t = s / 24.0
            cx = x0 + (x1 - x0) * t
            cy = y0 + (y1 - y0) * t
            ry = r0 + (r1 - r0) * t
            rx = ry * 1.45
            bx0 = max(0, int(cx - rx * 2))
            bx1 = min(W, int(cx + rx * 2) + 1)
            by0 = max(0, int(cy - ry * 2))
            by1 = min(H, int(cy + ry * 2) + 1)
            dx = (xx[by0:by1, bx0:bx1] - cx) / max(1.0, rx)
            dy = (yy[by0:by1, bx0:bx1] - cy) / max(1.0, ry)
            val = np.exp(-(dx * dx + dy * dy) * 1.35)
            creek_mask[by0:by1, bx0:bx1] = np.maximum(creek_mask[by0:by1, bx0:bx1], val)

    water_hue = smoothstep(-5.0, 22.0, B - R) * smoothstep(105.0, 155.0, B)
    creek_mask = circular_blur(np.clip(creek_mask * (0.35 + 0.65 * water_hue), 0.0, 1.0), 5, 1.5)

    oak_trunk_x = panel_x_to_pano_px(0, 0.205)
    oak_trunk = np.exp(-(((xx - oak_trunk_x) / 24.0) ** 2 + ((yy - 0.535 * H) / 48.0) ** 2))
    oak_canopy = (
        smoothstep(panel_x_to_pano_px(0, 0.145), panel_x_to_pano_px(0, 0.18), xx) *
        smoothstep(panel_x_to_pano_px(0, 0.405), panel_x_to_pano_px(0, 0.36), xx) *
        smoothstep(0.19 * H, 0.24 * H, yy) *
        smoothstep(0.54 * H, 0.46 * H, yy) *
        combined_alpha * (1.0 - oak_trunk * 0.85)
    )
    pine_canopy = (
        smoothstep(panel_x_to_pano_px(1, 0.18), panel_x_to_pano_px(1, 0.22), xx) *
        smoothstep(panel_x_to_pano_px(1, 0.55), panel_x_to_pano_px(1, 0.49), xx) *
        smoothstep(0.43 * H, 0.47 * H, yy) *
        smoothstep(0.69 * H, 0.56 * H, yy) *
        combined_alpha * 0.72
    )
    birch_canopy = (
        smoothstep(panel_x_to_pano_px(2, 0.28), panel_x_to_pano_px(2, 0.30), xx) *
        smoothstep(panel_x_to_pano_px(2, 0.39), panel_x_to_pano_px(2, 0.37), xx) *
        smoothstep(0.55 * H, 0.58 * H, yy) *
        smoothstep(0.66 * H, 0.62 * H, yy) *
        combined_alpha * 0.65
    )
    tree_w = circular_blur(np.clip(oak_canopy + pine_canopy + birch_canopy, 0.0, 1.0), 7, 2.0)

    yurt_soft = circular_blur(yurt_box.astype(np.float32), 11, 3.0)
    grass_w = np.clip(grass_w * (1.0 - tree_w * 0.9) * (1.0 - yurt_soft * 0.95) * (1.0 - creek_mask * 0.85), 0.0, 1.0)
    depth_w = np.clip((yy - (ridge_y[None, :] - 20.0)) / (0.50 * H), 0.0, 1.0) * 0.92

    mask_rgba = np.dstack([
        np.clip(grass_w * 255.0, 0, 255).astype(np.uint8),
        np.clip(tree_w * 255.0, 0, 255).astype(np.uint8),
        np.clip(depth_w * 255.0, 0, 255).astype(np.uint8),
        np.clip(creek_mask * 255.0, 0, 255).astype(np.uint8),
    ])
    Image.fromarray(mask_rgba, mode="RGBA").save(os.path.join(ASSETS_DIR, "pano_mask.png"), optimize=True)

    # Walkable horizon & metadata
    walk_y = ridge_y / float(H) + 0.022
    for x in range(W):
        if yurt_x0 - 15 <= x <= yurt_x1 + 15:
            walk_y[x] = max(walk_y[x], 0.685)
        if birch_x0 - 10 <= x <= birch_x1 + 10:
            walk_y[x] = max(walk_y[x], 0.665)
        if pine_x0 <= x <= pine_x1:
            walk_y[x] = max(walk_y[x], 0.685)

    pad = 24
    wy_p = np.concatenate([walk_y[-pad:], walk_y, walk_y[:pad]])
    wy_p = cv2.GaussianBlur(wy_p.astype(np.float32).reshape(1, -1), (21, 1), 5.0).ravel()
    walk_y_smooth = wy_p[pad:-pad]

    n_samples = 72
    walk_horizon = [round(float(walk_y_smooth[int(i * W / n_samples)]), 4) for i in range(n_samples)]
    yurt_chimneys = [
        [round(panel_x_to_world_u(2, 1.0 - 0.551), 5), 0.618],
        [round(panel_x_to_world_u(2, 1.0 - 0.602), 5), 0.619],
    ]
    yurt_lights = [
        [round(panel_x_to_world_u(2, 1.0 - 0.549), 5), 0.656, 1.0],
        [round(panel_x_to_world_u(2, 1.0 - 0.601), 5), 0.654, 0.85],
    ]
    shade_zones = [
        {"u": round(panel_x_to_world_u(0, 0.205), 5), "y": 0.585, "rx": 0.045, "ry": 0.055},
        {"u": round(panel_x_to_world_u(1, 0.340), 5), "y": 0.695, "rx": 0.055, "ry": 0.045},
        {"u": round(panel_x_to_world_u(2, 1.0 - 0.665), 5), "y": 0.670, "rx": 0.032, "ry": 0.040},
    ]
    pasture_stops = [
        {"name": "孤树荫畔",   "u": round(panel_x_to_world_u(0, 0.24), 5), "y": 0.625, "rest": True,  "stay": 14},
        {"name": "阳坡草海",   "u": round(panel_x_to_world_u(0, 0.62), 5), "y": 0.740, "rest": False, "stay": 13},
        {"name": "松林溪谷西", "u": round(panel_x_to_world_u(1, 0.16), 5), "y": 0.720, "rest": False, "stay": 13},
        {"name": "碧溪牧场",   "u": round(panel_x_to_world_u(1, 0.54), 5), "y": 0.825, "rest": False, "stay": 15},
        {"name": "远山右坡",   "u": round(panel_x_to_world_u(1, 0.86), 5), "y": 0.725, "rest": False, "stay": 13},
        {"name": "白桦毡房前", "u": round(panel_x_to_world_u(2, 1.0 - 0.62), 5), "y": 0.755, "rest": True,  "stay": 16},
        {"name": "野花黄金坡", "u": round(panel_x_to_world_u(2, 1.0 - 0.26), 5), "y": 0.790, "rest": False, "stay": 14},
    ]
    meta = {
        "panoW": PANO_W,
        "panoH": PANO_H,
        "panelStep": STEP,
        "walkHorizon": walk_horizon,
        "creekPath": creek_world_pts,
        "yurtChimneys": yurt_chimneys,
        "yurtLights": yurt_lights,
        "shadeZones": shade_zones,
        "pastureStops": pasture_stops,
    }
    with open(os.path.join(ASSETS_DIR, "pano_meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    with open(os.path.join(ASSETS_DIR, "pano_meta.js"), "w", encoding="utf-8") as f:
        f.write("window.ALTAI_PANO_META = " + json.dumps(meta, ensure_ascii=False) + ";\n")

    print("Rendering V2 verification crops...")
    for idx, seam_x in enumerate([0, STEP, STEP * 2]):
        crop_xs = (np.arange(-450, 450) + seam_x) % W
        Image.fromarray(pano_full[:, crop_xs, :]).save(os.path.join(DEBUG_DIR, f"seam_{idx + 1}.jpg"), quality=90)

    a_f = combined_alpha[:, :, None]
    shifted_bg = np.roll(backdrop_final, 380, axis=1).astype(np.float32)
    comp_shift = np.clip(meadow_rgb_clean * a_f + shifted_bg * (1.0 - a_f), 0, 255).astype(np.uint8)
    Image.fromarray(comp_shift[:, 0:1050, :]).save(os.path.join(DEBUG_DIR, "parallax_test_oak.jpg"), quality=92)
    Image.fromarray(comp_shift[:, 1100:2250, :]).save(os.path.join(DEBUG_DIR, "parallax_test_pines.jpg"), quality=92)
    Image.fromarray(comp_shift[:, 2350:3450, :]).save(os.path.join(DEBUG_DIR, "parallax_test_yurts.jpg"), quality=92)
    Image.fromarray(backdrop_final[:, 0:1050, :]).save(os.path.join(DEBUG_DIR, "backdrop_oak_inpaint.jpg"), quality=90)

    # Also save fast WebP versions alongside PNG/JPG fallback
    Image.fromarray(meadow_rgba, mode="RGBA").save(
        os.path.join(ASSETS_DIR, "pano_meadow.webp"), "WEBP", quality=90, method=6, alpha_quality=100
    )
    Image.fromarray(backdrop_final).save(
        os.path.join(ASSETS_DIR, "pano_backdrop.webp"), "WEBP", quality=88, method=6
    )

    print("DONE V5! Asset sizes:")
    for fn in ["pano_backdrop.webp", "pano_meadow.webp", "pano_mask.png", "pano_meta.json"]:
        fp = os.path.join(ASSETS_DIR, fn)
        print(f"  {fn}: {os.path.getsize(fp) / 1024:.1f} KB")


if __name__ == "__main__":
    main()
