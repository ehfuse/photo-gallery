import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import { createPortal } from "react-dom";
import { GALLERY_CSS } from "./styles";

export interface GalleryImage {
    /** Full-size image URL */
    src: string;
    /** Optional responsive sources for the large image */
    srcSet?: string;
    /** Smaller image for the thumbnail strip (falls back to `src`) */
    thumbnail?: string;
    /** Alternative text (falls back to `caption`) */
    alt?: string;
    /** Caption shown under the large image */
    caption?: string;
}

export interface PhotoGalleryLabels {
    dialog: string;
    close: string;
    prev: string;
    next: string;
    /** Thumbnail button label, `{n}` = 1-based number, `{total}` = count */
    thumbnail: string;
}

export interface PhotoGalleryProps {
    images: GalleryImage[];
    /** Whether the gallery is shown */
    open: boolean;
    /** Index shown when the gallery opens (and whenever this prop changes) */
    index?: number;
    onClose: () => void;
    /** Called when the shown image changes */
    onIndexChange?: (index: number) => void;
    /** Wrap from last to first and back. Default true */
    loop?: boolean;
    /** Show the thumbnail strip. Default true (hidden automatically for a single image) */
    thumbnails?: boolean;
    /** Show "3 / 6". Default true */
    counter?: boolean;
    /** Mouse wheel / trackpad scroll moves to the next or previous photo. Default true */
    wheel?: boolean;
    /** Close when the dark area around the image is clicked. Default true */
    closeOnBackdropClick?: boolean;
    /** Override texts (default English). `PHOTO_GALLERY_LABELS_KO` is exported for Korean */
    labels?: Partial<PhotoGalleryLabels>;
    /** Inject the default stylesheet. Default true — set false to ship your own CSS */
    injectStyles?: boolean;
    className?: string;
    style?: CSSProperties;
    zIndex?: number;
    /** Extra controls in the top bar, left of the close button — e.g. a "View post" button.
     *  A function gets the index of the photo on screen. Style them yourself or use the `ehpg-action` class (a pill button). */
    actions?: ReactNode | ((index: number) => ReactNode);
    /** A panel that slides in on the right (e.g. the post a photo belongs to). The photo area narrows beside it;
     *  on small screens it covers the gallery. Keys and the wheel inside it do not change photos. */
    side?: ReactNode;
    /** Show the side panel. Default false */
    sideOpen?: boolean;
    /** Esc while the side panel is open calls this instead of closing the gallery */
    onSideClose?: () => void;
    /** Side panel width (CSS length or px). Default 420 */
    sideWidth?: number | string;
}

export const PHOTO_GALLERY_LABELS_EN: PhotoGalleryLabels = {
    dialog: "Photo gallery",
    close: "Close",
    prev: "Previous photo",
    next: "Next photo",
    thumbnail: "Photo {n} of {total}",
};

export const PHOTO_GALLERY_LABELS_KO: PhotoGalleryLabels = {
    dialog: "사진 갤러리",
    close: "닫기",
    prev: "이전 사진",
    next: "다음 사진",
    thumbnail: "{total}장 중 {n}번째 사진",
};

const SWIPE_RATIO = 0.18;
const SWIPE_MIN = 50;
/** A wheel event this long after the previous one starts a new gesture (ms) */
const WHEEL_GESTURE_GAP = 180;
/** Never step faster than this on wheel (ms) */
const WHEEL_STEP_MIN = 280;
/** Cross-fade length — keep in step with the ehpg-in animation in styles.ts (ms) */
const FADE_MS = 400;
/** CSS variable set on <html> while open: width of the scrollbar the lock removed ("0px" if none) */
export const SCROLLBAR_GAP_VAR = "--ehpg-scrollbar-gap";
const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

function useStyleSheet(enabled: boolean) {
    useLayoutEffect(() => {
        if (!enabled || typeof document === "undefined") return;
        if (document.head.querySelector("style[data-ehpg]")) return;
        const el = document.createElement("style");
        el.setAttribute("data-ehpg", "");
        el.textContent = GALLERY_CSS;
        document.head.appendChild(el);
    }, [enabled]);
}

const clampIndex = (i: number, len: number) => (len ? Math.min(Math.max(i, 0), len - 1) : 0);

const Icon = ({ d }: { d: string }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d={d} />
    </svg>
);

export function PhotoGallery(props: PhotoGalleryProps) {
    const { images, open, index = 0, onClose, onIndexChange, loop = true, thumbnails = true, counter = true, wheel = true, closeOnBackdropClick = true, injectStyles = true, className, style, zIndex = 1300 } = props;
    const labels = { ...PHOTO_GALLERY_LABELS_EN, ...props.labels };
    const total = images.length;

    useStyleSheet(injectStyles);

    const [current, setCurrent] = useState(() => clampIndex(index, total));
    // The src that finished loading. Tied to the src (not a boolean reset in an effect):
    // a cached image can fire `load` before a "reset to false" effect runs, which left the
    // spinner up and the image hidden on the second open.
    const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
    // The photo fully on screen. While the next one loads and fades in, it stays underneath
    // so switching cross-fades instead of blinking through the dark background.
    const [shown, setShown] = useState<GalleryImage | null>(null);
    const [drag, setDrag] = useState(0);
    const [settling, setSettling] = useState(false);

    const rootRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<HTMLDivElement>(null);
    const thumbsRef = useRef<HTMLDivElement>(null);
    const pointer = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
    const dragged = useRef(false);
    const downOnBackdrop = useRef(false);
    const wheelState = useRef({ lastEvent: 0, lastDelta: 0, lastStep: 0 });
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    // Sync with the requested index when opening or when the prop changes.
    // Done during render (not in an effect) so a reopen never paints the image shown at the last close.
    const [synced, setSynced] = useState({ open, index, total });
    if (synced.open !== open || synced.index !== index || synced.total !== total) {
        setSynced({ open, index, total });
        if (open) setCurrent(clampIndex(index, total));
        else setShown(null);
    }

    const go = useCallback(
        (next: number) => {
            if (!total) return;
            let i = next;
            if (loop) i = ((next % total) + total) % total;
            else i = clampIndex(next, total);
            setCurrent((prev) => {
                if (prev !== i) onIndexChange?.(i);
                return i;
            });
        },
        [total, loop, onIndexChange],
    );

    const hasPrev = loop ? total > 1 : current > 0;
    const hasNext = loop ? total > 1 : current < total - 1;

    // Spinner until the shown image has loaded
    const image = images[current];
    const loaded = !!image && loadedSrc === image.src;
    const back = shown && image && shown.src !== image.src ? shown : null;
    useEffect(() => {
        if (!loaded || !image) return;
        const t = window.setTimeout(() => setShown(image), FADE_MS);
        return () => window.clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by src so an unmemoised `images` array does not restart the timer
    }, [loaded, image?.src]);
    const imgRef = useRef<HTMLImageElement>(null);
    useLayoutEffect(() => {
        // already complete (from cache) → its load event may have fired before React listened
        const el = imgRef.current;
        if (open && image && el?.complete && el.naturalWidth > 0) setLoadedSrc(image.src);
    }, [open, image?.src]);

    // Preload neighbours
    useEffect(() => {
        if (!open || total < 2 || typeof Image === "undefined") return;
        [current + 1, current - 1].forEach((n) => {
            const img = images[((n % total) + total) % total];
            if (img) {
                const pre = new Image();
                if (img.srcSet) pre.srcset = img.srcSet;
                pre.src = img.src;
            }
        });
    }, [open, current, images, total]);

    // Body scroll lock + focus in / focus back
    useEffect(() => {
        if (!open || typeof document === "undefined") return;
        const prevFocus = document.activeElement as HTMLElement | null;
        const html = document.documentElement;
        const body = document.body;
        const saved = { html: html.style.overflow, body: body.style.overflow, pad: body.style.paddingRight };
        // Lock on <html> too: when the page sets overflow on <html> (e.g. overflow-x: clip), body's
        // overflow no longer reaches the viewport, the scrollbar stays — and padding for a "removed"
        // scrollbar shifted the page sideways. Pad only by the width the lock actually freed.
        const before = html.clientWidth;
        const basePad = parseFloat(getComputedStyle(body).paddingRight) || 0;
        html.style.overflow = "hidden";
        body.style.overflow = "hidden";
        const gap = Math.max(0, html.clientWidth - before);
        if (gap > 0) body.style.paddingRight = `${basePad + gap}px`;
        // position: fixed elements are not moved by body padding — pages can use
        // `right: var(--ehpg-scrollbar-gap, 0px)` on them to keep them still too
        const savedVar = html.style.getPropertyValue(SCROLLBAR_GAP_VAR);
        html.style.setProperty(SCROLLBAR_GAP_VAR, `${gap}px`);
        rootRef.current?.focus({ preventScroll: true });
        return () => {
            html.style.overflow = saved.html;
            body.style.overflow = saved.body;
            body.style.paddingRight = saved.pad;
            if (savedVar) html.style.setProperty(SCROLLBAR_GAP_VAR, savedVar);
            else html.style.removeProperty(SCROLLBAR_GAP_VAR);
            prevFocus?.focus?.({ preventScroll: true });
        };
    }, [open]);

    // Keep the active thumbnail in view
    useEffect(() => {
        if (!open) return;
        const strip = thumbsRef.current;
        const el = strip?.children[current] as HTMLElement | undefined;
        if (!strip || !el) return;
        const left = el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2;
        strip.scrollTo({ left, behavior: "smooth" });
    }, [open, current]);

    const sideOpen = !!props.side && !!props.sideOpen;
    // closed panel: out of the tab order (set on the element — the `inert` prop differs between React versions)
    const sideRef = useRef<HTMLElement>(null);
    useEffect(() => {
        if (sideRef.current) (sideRef.current as HTMLElement & { inert: boolean }).inert = !sideOpen;
    }, [sideOpen, open]);
    const inSide = (target: EventTarget | null) => !!(target as HTMLElement | null)?.closest?.(".ehpg-side");
    const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
        // typing and moving inside the side panel (comment box, links) never changes the photo
        if (e.key !== "Escape" && e.key !== "Tab" && inSide(e.target)) return;
        switch (e.key) {
            case "Escape":
                e.preventDefault();
                if (sideOpen && props.onSideClose) props.onSideClose();
                else onCloseRef.current();
                return;
            case "ArrowLeft":
                e.preventDefault();
                if (hasPrev) go(current - 1);
                return;
            case "ArrowRight":
                e.preventDefault();
                if (hasNext) go(current + 1);
                return;
            case "Home":
                e.preventDefault();
                go(0);
                return;
            case "End":
                e.preventDefault();
                go(total - 1);
                return;
            case "Tab": {
                const nodes = rootRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
                if (!nodes || !nodes.length) return;
                const first = nodes[0];
                const last = nodes[nodes.length - 1];
                const active = document.activeElement;
                if (e.shiftKey && (active === first || active === rootRef.current)) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && active === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        }
    };

    // Wheel / trackpad → one photo per gesture. Trackpad momentum keeps sending (shrinking) deltas,
    // so a step needs a pause before it or a clearly stronger push, and a minimum interval.
    const onWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
        if (!wheel || total < 2 || e.ctrlKey) return; // ctrl = pinch zoom
        if (inSide(e.target)) return; // the side panel scrolls
        const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
        // sideways scrolling over an overflowing thumbnail strip scrolls the strip
        const strip = thumbsRef.current;
        if (horizontal && strip && strip.contains(e.target as Node) && strip.scrollWidth > strip.clientWidth) return;
        const d = horizontal ? e.deltaX : e.deltaY;
        const w = wheelState.current;
        const now = e.timeStamp || performance.now();
        const gap = now - w.lastEvent;
        const prev = w.lastDelta;
        w.lastEvent = now;
        w.lastDelta = d;
        if (Math.abs(d) < 2) return;
        const fresh = gap > WHEEL_GESTURE_GAP || Math.sign(d) !== Math.sign(prev) || Math.abs(d) > Math.abs(prev) * 1.6 + 4 || e.deltaMode !== 0;
        if (!fresh || now - w.lastStep < WHEEL_STEP_MIN) return;
        if (d > 0 ? !hasNext : !hasPrev) return;
        w.lastStep = now;
        go(current + (d > 0 ? 1 : -1));
    };

    // Swipe / drag on the stage
    const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
        // a backdrop click must start on the backdrop (pressing a button and sliding off must not close)
        const t = e.target as HTMLElement;
        downOnBackdrop.current = t === e.currentTarget || t.classList.contains("ehpg-track");
        if (e.button !== 0 || total < 2) return;
        if ((e.target as HTMLElement).closest("button")) return;
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
        dragged.current = false;
        setSettling(false);
    };
    const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
        const p = pointer.current;
        if (!p || p.id !== e.pointerId) return;
        const dx = e.clientX - p.x;
        const dy = e.clientY - p.y;
        if (!p.moved) {
            if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
            p.moved = true;
            dragged.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
        }
        // resist at the ends when not looping
        const edge = (!hasPrev && dx > 0) || (!hasNext && dx < 0);
        setDrag(edge ? dx / 3 : dx);
    };
    const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
        const p = pointer.current;
        if (!p || p.id !== e.pointerId) return;
        pointer.current = null;
        if (!p.moved) return;
        const width = stageRef.current?.clientWidth || window.innerWidth;
        const dx = e.clientX - p.x;
        const limit = Math.max(SWIPE_MIN, width * SWIPE_RATIO);
        setSettling(true);
        setDrag(0);
        if (dx <= -limit && hasNext) go(current + 1);
        else if (dx >= limit && hasPrev) go(current - 1);
    };

    const onStageClick = (e: ReactMouseEvent<HTMLDivElement>) => {
        if (dragged.current) {
            dragged.current = false;
            return;
        }
        if (!closeOnBackdropClick || !downOnBackdrop.current) return;
        downOnBackdrop.current = false;
        const t = e.target as HTMLElement;
        if (t === e.currentTarget || t.classList.contains("ehpg-track")) onCloseRef.current();
    };

    if (!open || !total || typeof document === "undefined") return null;

    const showThumbs = thumbnails && total > 1;
    const caption = image?.caption;

    return createPortal(
        <div
            ref={rootRef}
            className={`ehpg-root${props.side ? " has-side" : ""}${sideOpen ? " is-side-open" : ""}${className ? ` ${className}` : ""}`}
            style={{ zIndex, ...(props.sideWidth !== undefined ? { ["--ehpg-side-w" as string]: typeof props.sideWidth === "number" ? `${props.sideWidth}px` : props.sideWidth } : null), ...style }}
            role="dialog"
            aria-modal="true"
            aria-label={labels.dialog}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            onWheel={onWheel}
        >
            <div className="ehpg-top">
                <span className="ehpg-counter" aria-live="polite">
                    {counter && total > 1 ? `${current + 1} / ${total}` : ""}
                </span>
                {props.actions ? <div className="ehpg-actions">{typeof props.actions === "function" ? props.actions(current) : props.actions}</div> : null}
                <button type="button" className="ehpg-btn ehpg-close" aria-label={labels.close} onClick={() => onCloseRef.current()}>
                    <Icon d="M6 6l12 12M18 6L6 18" />
                </button>
            </div>

            <div
                ref={stageRef}
                className="ehpg-stage"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onClick={onStageClick}
            >
                {total > 1 && (
                    <button type="button" className="ehpg-btn ehpg-nav ehpg-prev" aria-label={labels.prev} disabled={!hasPrev} onClick={() => go(current - 1)}>
                        <Icon d="M15 5l-7 7 7 7" />
                    </button>
                )}
                <div className={`ehpg-track${settling ? " is-settling" : ""}`} style={{ transform: drag ? `translate3d(${drag}px,0,0)` : undefined }} onTransitionEnd={() => setSettling(false)}>
                    {back && (
                        <img
                            key={`back-${back.src}`}
                            className={`ehpg-img ehpg-img-back${loaded ? " is-leaving" : ""}`}
                            src={back.src}
                            srcSet={back.srcSet}
                            sizes={back.srcSet ? "100vw" : undefined}
                            alt=""
                            aria-hidden="true"
                            draggable={false}
                        />
                    )}
                    {image && (
                        <img
                            key={image.src}
                            ref={imgRef}
                            className={`ehpg-img${loaded ? " is-loaded" : ""}`}
                            src={image.src}
                            srcSet={image.srcSet}
                            sizes={image.srcSet ? "100vw" : undefined}
                            alt={image.alt ?? image.caption ?? ""}
                            draggable={false}
                            onLoad={() => setLoadedSrc(image.src)}
                            onError={() => setLoadedSrc(image.src)}
                        />
                    )}
                </div>
                {!loaded && <span className="ehpg-spinner" aria-hidden="true" />}
                {total > 1 && (
                    <button type="button" className="ehpg-btn ehpg-nav ehpg-next" aria-label={labels.next} disabled={!hasNext} onClick={() => go(current + 1)}>
                        <Icon d="M9 5l7 7-7 7" />
                    </button>
                )}
            </div>

            <p className="ehpg-caption">{caption}</p>

            {showThumbs ? (
                <div ref={thumbsRef} className="ehpg-thumbs">
                    {images.map((img, i) => (
                        <button
                            key={`${img.src}-${i}`}
                            type="button"
                            className="ehpg-thumb"
                            aria-current={i === current ? "true" : undefined}
                            aria-label={labels.thumbnail.replace("{n}", String(i + 1)).replace("{total}", String(total))}
                            onClick={() => go(i)}
                        >
                            <img src={img.thumbnail ?? img.src} alt="" loading="lazy" decoding="async" draggable={false} />
                        </button>
                    ))}
                </div>
            ) : (
                <div />
            )}
            {props.side ? (
                <aside ref={sideRef} className="ehpg-side" aria-hidden={sideOpen ? undefined : true}>
                    <div className="ehpg-side-inner">{props.side}</div>
                </aside>
            ) : null}
        </div>,
        document.body,
    );
}

export default PhotoGallery;
