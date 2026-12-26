/**
 * Default styles. Injected once per document as <style data-ehpg>.
 * Theme with CSS variables on .ehpg-root (or any ancestor via the `style`/`className` props):
 *   --ehpg-bg, --ehpg-fg, --ehpg-accent, --ehpg-button-bg, --ehpg-button-bg-hover,
 *   --ehpg-thumb-w, --ehpg-thumb-h, --ehpg-radius, --ehpg-font
 */
export const GALLERY_CSS: string = `
.ehpg-root {
    --ehpg-bg: rgba(10, 12, 11, 0.97);
    --ehpg-fg: #fff;
    --ehpg-accent: #fff;
    --ehpg-button-bg: rgba(255, 255, 255, 0.12);
    --ehpg-button-bg-hover: rgba(255, 255, 255, 0.24);
    --ehpg-thumb-w: 76px;
    --ehpg-thumb-h: 56px;
    --ehpg-radius: 8px;
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto auto;
    background: var(--ehpg-bg);
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
    color: var(--ehpg-fg);
    font-family: var(--ehpg-font, inherit);
    outline: none;
    animation: ehpg-fade 0.2s ease-out;
    -webkit-tap-highlight-color: transparent;
}
/* side panel (props.side) — the root becomes two columns; the photo column narrows as the panel opens */
.ehpg-root.has-side {
    --ehpg-side-w: 420px;
    grid-template-columns: minmax(0, 1fr) 0px;
    transition: grid-template-columns 0.32s cubic-bezier(0.2, 0.7, 0.2, 1);
}
.ehpg-root.has-side.is-side-open {
    grid-template-columns: minmax(0, 1fr) min(var(--ehpg-side-w), 100vw);
}
.ehpg-root.has-side > :not(.ehpg-side) {
    grid-column: 1;
}
.ehpg-side {
    grid-column: 2;
    grid-row: 1 / -1;
    position: relative;
    min-width: 0;
    overflow: hidden;
    background: var(--ehpg-side-bg, #16181a);
    border-left: 1px solid rgba(255, 255, 255, 0.08);
}
.ehpg-side-inner {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: min(var(--ehpg-side-w), 100vw);
    overflow-y: auto;
    overscroll-behavior: contain;
}
.ehpg-root *,
.ehpg-root *::before,
.ehpg-root *::after {
    box-sizing: border-box;
}
.ehpg-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 14px 8px 20px;
    min-height: 60px;
}
.ehpg-counter {
    font-size: 14px;
    letter-spacing: 0.06em;
    opacity: 0.8;
    font-variant-numeric: tabular-nums;
}
.ehpg-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
}
.ehpg-action {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 40px;
    padding: 0 16px;
    border: 0;
    border-radius: 20px;
    background: var(--ehpg-button-bg);
    color: inherit;
    font: inherit;
    font-size: 15px;
    cursor: pointer;
    white-space: nowrap;
    transition: background 0.2s;
}
.ehpg-action:hover {
    background: var(--ehpg-button-bg-hover);
}
.ehpg-action:focus-visible {
    outline: 2px solid var(--ehpg-accent);
    outline-offset: 2px;
}
.ehpg-action svg {
    width: 18px;
    height: 18px;
}
.ehpg-btn {
    display: inline-grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--ehpg-button-bg);
    color: inherit;
    cursor: pointer;
    transition: background 0.2s, opacity 0.2s, transform 0.2s;
}
.ehpg-btn:hover {
    background: var(--ehpg-button-bg-hover);
}
.ehpg-btn:focus-visible,
.ehpg-thumb:focus-visible {
    outline: 2px solid var(--ehpg-accent);
    outline-offset: 2px;
}
.ehpg-btn:disabled {
    opacity: 0.25;
    cursor: default;
}
.ehpg-btn svg {
    width: 22px;
    height: 22px;
}
.ehpg-stage {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 84px;
    overflow: hidden;
    /* the gallery handles every touch on the photo: swipe, pinch zoom, double tap */
    touch-action: none;
    user-select: none;
}
.ehpg-stage.is-zoomed {
    cursor: grab;
}
/* a pinch that starts outside the photo must not zoom the page behind */
.ehpg-top,
.ehpg-caption,
.ehpg-thumbs {
    touch-action: pan-x pan-y;
}
.ehpg-track {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    will-change: transform;
}
.ehpg-track.is-settling {
    transition: transform 0.25s ease-out;
}
.ehpg-img.is-settling {
    transition: transform 0.25s ease-out;
}
.ehpg-img {
    display: block;
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    border-radius: 4px;
    opacity: 0;
    -webkit-user-drag: none;
    user-select: none;
}
/* an animation (not a transition) so a photo already in cache fades in too */
.ehpg-img.is-loaded {
    position: relative;
    opacity: 1;
    animation: ehpg-in 0.4s ease-in-out;
}
/* it slid in under the finger — already visible, no fade */
.ehpg-img.is-still {
    animation: none;
}
/* the neighbour beside the current photo while swiping — sized like the previous photo below */
.ehpg-img-side {
    position: absolute;
    inset: 0;
    margin: auto;
    opacity: 1;
    pointer-events: none;
}
/* the previous photo — stays while the new one loads, then fades out while the new one fades in (a true cross-fade) */
.ehpg-img-back {
    /* same size as when it was on screen — centred at its own size within the same max-width / max-height.
       (100% × 100% with object-fit stretched a smaller photo up to the whole stage, so it grew while fading out) */
    position: absolute;
    inset: 0;
    margin: auto;
    opacity: 1;
    pointer-events: none;
}
.ehpg-img-back.is-leaving {
    opacity: 0;
    animation: ehpg-out 0.4s ease-in-out;
}
.ehpg-spinner {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 34px;
    height: 34px;
    margin: -17px 0 0 -17px;
    border: 3px solid rgba(255, 255, 255, 0.2);
    border-top-color: var(--ehpg-accent);
    border-radius: 50%;
    opacity: 0;
    /* only after a short wait — a quick load should not flash a spinner */
    animation: ehpg-spin 0.8s linear infinite, ehpg-show 0s 0.25s forwards;
    pointer-events: none;
}
.ehpg-nav {
    position: absolute;
    top: 50%;
    z-index: 1;
    width: 52px;
    height: 52px;
    margin-top: -26px;
}
.ehpg-nav svg {
    width: 26px;
    height: 26px;
}
.ehpg-prev {
    left: 16px;
}
.ehpg-next {
    right: 16px;
}
.ehpg-caption {
    min-height: 1.6em;
    margin: 0;
    padding: 12px 20px 4px;
    text-align: center;
    font-size: 15px;
    line-height: 1.6;
    opacity: 0.92;
}
/* some photos have a caption and some don't: keep one line free so the photo does not jump up and down between them */
.ehpg-root.has-captions .ehpg-caption {
    min-height: calc(1.6em + 16px);
}
.ehpg-thumbs {
    display: flex;
    gap: 8px;
    padding: 10px 16px 18px;
    overflow-x: auto;
    scrollbar-width: none;
    justify-content: safe center;
}
.ehpg-thumbs::-webkit-scrollbar {
    display: none;
}
.ehpg-thumb {
    flex: none;
    width: var(--ehpg-thumb-w);
    height: var(--ehpg-thumb-h);
    padding: 0;
    border: 0;
    border-radius: var(--ehpg-radius);
    overflow: hidden;
    background: rgba(255, 255, 255, 0.08);
    opacity: 0.45;
    cursor: pointer;
    transition: opacity 0.2s, box-shadow 0.2s;
}
.ehpg-thumb:hover {
    opacity: 0.8;
}
.ehpg-thumb[aria-current="true"] {
    opacity: 1;
    box-shadow: 0 0 0 2px var(--ehpg-accent);
}
.ehpg-thumb img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    -webkit-user-drag: none;
}
.ehpg-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}
@media (max-width: 640px) {
    .ehpg-root {
        --ehpg-thumb-w: 58px;
        --ehpg-thumb-h: 44px;
    }
    .ehpg-stage {
        padding: 0;
    }
    /* small screens — the panel covers the gallery, sliding in from the right */
    .ehpg-root.has-side,
    .ehpg-root.has-side.is-side-open {
        grid-template-columns: minmax(0, 1fr) 0px;
    }
    /* absolute over every column — the root's backdrop-filter makes it the containing block, so a fixed panel would sit in the 0px column */
    .ehpg-side {
        grid-column: 1 / -1;
        position: absolute;
        inset: 0;
        z-index: 2;
        border-left: 0;
        transform: translateX(100%);
        transition: transform 0.32s cubic-bezier(0.2, 0.7, 0.2, 1);
    }
    .ehpg-root.is-side-open .ehpg-side {
        transform: none;
    }
    .ehpg-side-inner {
        width: 100%;
    }
    .ehpg-img {
        border-radius: 0;
    }
    .ehpg-nav {
        width: 40px;
        height: 40px;
        margin-top: -20px;
        background: rgba(0, 0, 0, 0.35);
    }
    .ehpg-prev {
        left: 8px;
    }
    .ehpg-next {
        right: 8px;
    }
    .ehpg-thumbs {
        gap: 6px;
        padding: 8px 10px calc(12px + env(safe-area-inset-bottom));
    }
}
@media (hover: none) {
    .ehpg-btn:hover {
        background: var(--ehpg-button-bg);
    }
}
@keyframes ehpg-fade {
    from {
        opacity: 0;
    }
}
@keyframes ehpg-out {
    from {
        opacity: 1;
    }
}
@keyframes ehpg-in {
    from {
        opacity: 0;
    }
}
@keyframes ehpg-show {
    to {
        opacity: 1;
    }
}
@keyframes ehpg-spin {
    to {
        transform: rotate(360deg);
    }
}
@media (prefers-reduced-motion: reduce) {
    .ehpg-root,
    .ehpg-img,
    .ehpg-root.has-side,
    .ehpg-side,
    .ehpg-track.is-settling,
    .ehpg-img.is-settling {
        animation: none;
        transition: none;
    }
}
`;
