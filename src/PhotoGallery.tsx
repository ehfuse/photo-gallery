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
/** Space between two photos while swiping (px) */
const SLIDE_GAP = 16;
/** Slide length after the finger lets go — keep in step with .ehpg-track.is-settling in styles.ts (ms) */
const SLIDE_MS = 250;
/** A wheel event this long after the previous one starts a new gesture (ms) */
const WHEEL_GESTURE_GAP = 180;
/** Never step faster than this on wheel (ms) */
const WHEEL_STEP_MIN = 280;
/** Cross-fade length — keep in step with the ehpg-in animation in styles.ts (ms) */
const FADE_MS = 400;
/** CSS variable set on <html> while open: width of the scrollbar the lock removed ("0px" if none) */
export const SCROLLBAR_GAP_VAR = "--ehpg-scrollbar-gap";
/** Largest zoom (pinch, trackpad pinch) and the zoom of a double tap / double click */
const ZOOM_MAX = 4;
const ZOOM_TAP = 2.5;
/** While two fingers are down the photo may shrink a little below its size; it springs back when released */
const ZOOM_MIN = 0.8;
/** Two taps this close in time (ms) and place (px) are a double tap */
const TAP_GAP = 300;
const TAP_SLOP = 30;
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

/** Zoom of one photo. Tied to its src, so another photo always starts unzoomed */
interface Zoom {
    src: string;
    scale: number;
    x: number;
    y: number;
}
const zoomStyle = (zoom: Zoom | null, src: string): CSSProperties | undefined =>
    zoom && zoom.src === src && (zoom.scale !== 1 || zoom.x || zoom.y) ? { transform: `translate3d(${zoom.x}px,${zoom.y}px,0) scale(${zoom.scale})` } : undefined;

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
    // The neighbour that follows the finger: -1 previous, 1 next
    const [side, setSide] = useState<-1 | 0 | 1>(0);
    // The photo that arrived by sliding — it is already on screen, so it must not fade in again
    const [still, setStill] = useState<string | null>(null);
    // A swipe on its way to photo `to`; the index changes when the slide ends
    const sliding = useRef<{ to: number; timer: number } | null>(null);
    const [zoom, setZoomState] = useState<Zoom | null>(null);
    const [zoomSettling, setZoomSettling] = useState(false);

    const rootRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<HTMLDivElement>(null);
    const thumbsRef = useRef<HTMLDivElement>(null);
    const pointer = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
    const dragged = useRef(false);
    // Zoom gestures. The ref mirrors the state: several pointer events can arrive before a render
    const zoomRef = useRef<Zoom | null>(null);
    const fingers = useRef(new Map<number, { x: number; y: number }>());
    const pinch = useRef<{ dist: number; x: number; y: number; from: Zoom } | null>(null);
    const pan = useRef<{ id: number; x: number; y: number; from: Zoom } | null>(null);
    const down = useRef<{ x: number; y: number; t: number } | null>(null);
    const lastTap = useRef<{ x: number; y: number; t: number } | null>(null);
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
        else {
            setShown(null);
            setZoomState(null);
            zoomRef.current = null;
            setDrag(0);
            setSettling(false);
            setSide(0);
            setStill(null);
        }
    }
    const stopSlide = () => {
        if (sliding.current) window.clearTimeout(sliding.current.timer);
        sliding.current = null;
    };
    useEffect(() => stopSlide, [open]);

    const go = useCallback(
        (next: number) => {
            if (!total) return;
            // a button, key or thumbnail pressed while a swipe is still sliding takes over
            if (sliding.current) {
                stopSlide();
                setDrag(0);
                setSettling(false);
                setSide(0);
            }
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

    /** The slide has arrived: the neighbour becomes the current photo, in the same place on screen */
    const arrive = () => {
        const to = sliding.current?.to;
        const next = to === undefined ? undefined : images[to];
        stopSlide();
        setDrag(0);
        setSettling(false);
        setSide(0);
        if (to === undefined || !next) return;
        setStill(next.src);
        setShown(next);
        go(to);
    };
    const arriveRef = useRef(arrive);
    arriveRef.current = arrive;

    const hasPrev = loop ? total > 1 : current > 0;
    const hasNext = loop ? total > 1 : current < total - 1;

    // Spinner until the shown image has loaded
    const image = images[current];
    const loaded = !!image && loadedSrc === image.src;
    const back = shown && image && shown.src !== image.src ? shown : null;
    const beside = side && total > 1 ? images[(current + side + total) % total] : undefined;
    const slideStep = () => (stageRef.current?.clientWidth || window.innerWidth) + SLIDE_GAP;
    useEffect(() => {
        if (still && still !== image?.src) setStill(null);
    }, [still, image?.src]);
    useEffect(() => {
        if (!loaded || !image) return;
        const t = window.setTimeout(() => {
            setShown(image);
            // the previous photo kept its zoom while it faded out; now it is gone, coming back to it starts unzoomed
            if (zoomRef.current && zoomRef.current.src !== image.src) {
                zoomRef.current = null;
                setZoomState(null);
            }
        }, FADE_MS);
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

    // ---- Zoom -------------------------------------------------------------------------------
    // The photo is centred in the stage, so a zoom is a scale plus an offset from the stage centre.
    const currentZoom = (): Zoom => (image && zoomRef.current?.src === image.src ? zoomRef.current : { src: image?.src ?? "", scale: 1, x: 0, y: 0 });
    const zoomed = !!image && zoom?.src === image.src && zoom.scale > 1;
    const setZoom = (next: Zoom, settle = false) => {
        zoomRef.current = next;
        setZoomSettling(settle);
        setZoomState(next);
    };
    /** Keep the photo's edges from coming inside the stage */
    const within = (z: Zoom): Zoom => {
        const stage = stageRef.current;
        const img = imgRef.current;
        if (!stage || !img) return z;
        const mx = Math.max(0, (img.offsetWidth * z.scale - stage.clientWidth) / 2);
        const my = Math.max(0, (img.offsetHeight * z.scale - stage.clientHeight) / 2);
        return { ...z, x: Math.min(mx, Math.max(-mx, z.x)), y: Math.min(my, Math.max(-my, z.y)) };
    };
    /** Zoom `from` to `scale` so that what was under (fromX, fromY) is now under (toX, toY) — client coordinates */
    const zoomAt = (from: Zoom, scale: number, fromX: number, fromY: number, toX = fromX, toY = fromY): Zoom => {
        const box = stageRef.current?.getBoundingClientRect();
        if (!box) return from;
        const cx = box.left + box.width / 2;
        const cy = box.top + box.height / 2;
        const k = scale / from.scale;
        return within({ src: from.src, scale, x: toX - cx - (fromX - cx - from.x) * k, y: toY - cy - (fromY - cy - from.y) * k });
    };
    const twoFingers = () => {
        const [a, b] = [...fingers.current.values()];
        return { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    // Trackpad pinch (and ctrl + wheel) arrives as a wheel event with ctrlKey. React's wheel listener is passive,
    // so the browser would zoom the whole page — listen natively to stop that
    const pinchWheel = useRef<(e: WheelEvent) => void>(() => undefined);
    pinchWheel.current = (e) => {
        if (!e.ctrlKey || !loaded) return;
        e.preventDefault();
        const from = currentZoom();
        const step = Math.max(-40, Math.min(40, e.deltaMode === 0 ? e.deltaY : e.deltaY * 16));
        const scale = Math.min(ZOOM_MAX, Math.max(1, from.scale * Math.exp(-step * 0.01)));
        setZoom(zoomAt(from, scale, e.clientX, e.clientY));
    };
    useEffect(() => {
        const stage = stageRef.current;
        if (!open || !stage) return;
        const onNativeWheel = (e: WheelEvent) => pinchWheel.current(e);
        // turning the phone changes the photo's size — start over
        const onResize = () => {
            zoomRef.current = null;
            setZoomState(null);
        };
        // touch-action: none stops the page from scrolling, but the browser still counts a quick swipe as a fling and drops
        // the first tap that follows (the close button needed two). Taking the moves ourselves leaves no fling behind.
        const onNativeTouchMove = (e: TouchEvent) => {
            if (e.cancelable) e.preventDefault();
        };
        stage.addEventListener("wheel", onNativeWheel, { passive: false });
        stage.addEventListener("touchmove", onNativeTouchMove, { passive: false });
        window.addEventListener("resize", onResize);
        return () => {
            stage.removeEventListener("wheel", onNativeWheel);
            stage.removeEventListener("touchmove", onNativeTouchMove);
            window.removeEventListener("resize", onResize);
            fingers.current.clear();
            pinch.current = null;
            pan.current = null;
            pointer.current = null;
        };
    }, [open]);

    // Wheel / trackpad → one photo per gesture. Trackpad momentum keeps sending (shrinking) deltas,
    // so a step needs a pause before it or a clearly stronger push, and a minimum interval.
    const onWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
        if (e.ctrlKey || inSide(e.target)) return; // ctrl = pinch zoom, the side panel scrolls
        if (zoomed && stageRef.current?.contains(e.target as Node)) {
            // zoomed in: scrolling moves around the photo instead of changing it
            const k = e.deltaMode === 0 ? 1 : 16;
            const z = currentZoom();
            setZoom(within({ ...z, x: z.x - e.deltaX * k, y: z.y - e.deltaY * k }));
            return;
        }
        if (!wheel || total < 2) return;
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

    // Pointers on the stage: one finger swipes to another photo (or moves around a zoomed one), two fingers pinch,
    // a double tap zooms in and back out
    const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
        // a backdrop click must start on the backdrop (pressing a button and sliding off must not close)
        const t = e.target as HTMLElement;
        downOnBackdrop.current = t === e.currentTarget || t.classList.contains("ehpg-track");
        if (e.button !== 0) return;
        if ((e.target as HTMLElement).closest("button")) return;
        // the first finger of a new touch — forget any finger whose end never arrived
        if (e.isPrimary) {
            fingers.current.clear();
            pinch.current = null;
        }
        if (fingers.current.size >= 2) return;
        // the next swipe can start before the last one has finished sliding
        if (sliding.current) arrive();
        fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        setSettling(false);
        if (fingers.current.size === 2) {
            pointer.current = null;
            pan.current = null;
            down.current = null;
            lastTap.current = null;
            setDrag(0);
            dragged.current = true; // the click that may follow must not close the gallery
            if (!loaded) return;
            for (const id of fingers.current.keys()) e.currentTarget.setPointerCapture(id);
            pinch.current = { ...twoFingers(), from: currentZoom() };
            return;
        }
        dragged.current = false;
        down.current = t === imgRef.current ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
        if (zoomed) pan.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: currentZoom() };
        else if (total > 1) pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    };
    const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
        const finger = fingers.current.get(e.pointerId);
        if (!finger) return;
        finger.x = e.clientX;
        finger.y = e.clientY;
        if (pinch.current) {
            const { dist, x, y, from } = pinch.current;
            const now = twoFingers();
            const scale = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, (from.scale * now.dist) / dist));
            setZoom(zoomAt(from, scale, x, y, now.x, now.y));
            return;
        }
        if (pan.current?.id === e.pointerId) {
            const { x, y, from } = pan.current;
            const [mx, my] = [e.clientX - x, e.clientY - y];
            if (!dragged.current) {
                if (Math.hypot(mx, my) < 8) return;
                dragged.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
            }
            setZoom(within({ ...from, x: from.x + mx, y: from.y + my }));
            return;
        }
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
        setSide(edge || !dx ? 0 : dx < 0 ? 1 : -1);
        setDrag(edge ? dx / 3 : dx);
    };
    const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
        if (!fingers.current.delete(e.pointerId)) return;
        if (pinch.current) {
            pinch.current = null;
            const z = currentZoom();
            // close to its own size (or smaller) → back to exactly that
            if (z.scale < 1.05) setZoom({ ...z, scale: 1, x: 0, y: 0 }, true);
            else {
                // the finger still down goes on moving the zoomed photo
                const [rest] = fingers.current;
                if (rest) pan.current = { id: rest[0], ...rest[1], from: z };
            }
            return;
        }
        if (pan.current?.id === e.pointerId) pan.current = null;
        const p = pointer.current?.id === e.pointerId ? pointer.current : null;
        if (p) pointer.current = null;
        const start = down.current;
        down.current = null;
        if (e.type !== "pointercancel" && loaded && start && !dragged.current && e.timeStamp - start.t < TAP_GAP && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) {
            const before = lastTap.current;
            if (before && e.timeStamp - before.t < TAP_GAP && Math.hypot(e.clientX - before.x, e.clientY - before.y) < TAP_SLOP) {
                lastTap.current = null;
                const from = currentZoom();
                setZoom(from.scale > 1 ? { ...from, scale: 1, x: 0, y: 0 } : zoomAt(from, ZOOM_TAP, e.clientX, e.clientY), true);
            } else lastTap.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
            return;
        }
        if (!p?.moved) return;
        const width = stageRef.current?.clientWidth || window.innerWidth;
        const dx = e.clientX - p.x;
        const limit = Math.max(SWIPE_MIN, width * SWIPE_RATIO);
        setSettling(true);
        const dir = e.type === "pointercancel" ? 0 : dx <= -limit && hasNext ? 1 : dx >= limit && hasPrev ? -1 : 0;
        // too short: the photo springs back
        if (!dir) return setDrag(0);
        setSide(dir);
        setDrag(-dir * slideStep());
        // transitionend normally ends the slide; the timer covers browsers that never send it (reduced motion, hidden tab)
        sliding.current = { to: (current + dir + total) % total, timer: window.setTimeout(() => arriveRef.current(), SLIDE_MS + 50) };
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
            className={`ehpg-root${images.some((i) => i.caption) ? " has-captions" : ""}${props.side ? " has-side" : ""}${sideOpen ? " is-side-open" : ""}${className ? ` ${className}` : ""}`}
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
                className={`ehpg-stage${zoomed ? " is-zoomed" : ""}`}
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
                <div className={`ehpg-track${settling ? " is-settling" : ""}`} style={{ transform: drag ? `translate3d(${drag}px,0,0)` : undefined }} onTransitionEnd={(e) => (e.target === e.currentTarget ? arrive() : setZoomSettling(false))}>
                    {back && (
                        <img
                            key={`back-${back.src}`}
                            className={`ehpg-img ehpg-img-back${loaded ? " is-leaving" : ""}`}
                            src={back.src}
                            srcSet={back.srcSet}
                            style={zoomStyle(zoom, back.src)}
                            sizes={back.srcSet ? "100vw" : undefined}
                            alt=""
                            aria-hidden="true"
                            draggable={false}
                        />
                    )}
                    {beside && beside.src !== image?.src && (
                        // same key as the current photo below: when the slide ends the very same element stays on screen
                        <img
                            key={beside.src}
                            className="ehpg-img ehpg-img-side"
                            src={beside.src}
                            srcSet={beside.srcSet}
                            style={{ transform: `translate3d(${side * slideStep()}px,0,0)` }}
                            sizes={beside.srcSet ? "100vw" : undefined}
                            alt=""
                            aria-hidden="true"
                            draggable={false}
                        />
                    )}
                    {image && (
                        <img
                            key={image.src}
                            ref={imgRef}
                            className={`ehpg-img${loaded ? " is-loaded" : ""}${still === image.src ? " is-still" : ""}${zoomSettling ? " is-settling" : ""}`}
                            src={image.src}
                            srcSet={image.srcSet}
                            style={zoomStyle(zoom, image.src)}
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
