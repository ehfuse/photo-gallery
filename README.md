# @ehfuse/photo-gallery

A lightweight React photo gallery modal: a large image, prev / next buttons, a thumbnail strip, keyboard and swipe support. No dependencies besides React.

- Large image with a loading spinner; photos cross-fade (the old one fades out while the new one fades in)
- `<` `>` buttons, optional looping
- Thumbnail strip that keeps the current photo centred
- Keyboard: `←` `→` `Home` `End` `Esc`, focus stays inside the dialog
- Swipe / drag to change photos (touch, pen, mouse) — the next photo follows the finger and slides in
- Pinch to zoom up to 4×, drag to move around the zoomed photo, double tap / double click to zoom in and back out (trackpad pinch works too)
- Locks page scroll while open and returns focus when closed
- Preloads the next and previous photos
- Themeable with CSS variables; English and Korean labels included

## Install

```bash
npm install @ehfuse/photo-gallery
```

React 17 or later.

## Usage

```tsx
import { useState } from "react";
import { PhotoGallery, type GalleryImage } from "@ehfuse/photo-gallery";

const photos: GalleryImage[] = [
    { src: "/photos/garden-1920.webp", thumbnail: "/photos/garden-480.webp", caption: "Garden" },
    { src: "/photos/path-1920.webp", thumbnail: "/photos/path-480.webp", caption: "Path" },
];

export function Gallery() {
    const [index, setIndex] = useState<number | null>(null);
    return (
        <>
            {photos.map((p, i) => (
                <button key={p.src} onClick={() => setIndex(i)}>
                    <img src={p.thumbnail} alt={p.caption} />
                </button>
            ))}
            <PhotoGallery images={photos} open={index !== null} index={index ?? 0} onClose={() => setIndex(null)} />
        </>
    );
}
```

## Props

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `images` | `GalleryImage[]` | required | `{ src, srcSet?, thumbnail?, alt?, caption? }` |
| `open` | `boolean` | required | Show or hide the gallery |
| `index` | `number` | `0` | Photo shown when the gallery opens |
| `onClose` | `() => void` | required | Close button, `Esc`, or a click on the dark area |
| `onIndexChange` | `(index) => void` | | Called when the photo changes |
| `loop` | `boolean` | `true` | Wrap from the last photo to the first |
| `thumbnails` | `boolean` | `true` | Show the thumbnail strip (hidden for a single photo) |
| `counter` | `boolean` | `true` | Show `3 / 6` |
| `wheel` | `boolean` | `true` | Mouse wheel / trackpad scroll moves one photo per gesture (moves around the photo while zoomed in) |
| `closeOnBackdropClick` | `boolean` | `true` | Close on a click around the photo |
| `labels` | `Partial<PhotoGalleryLabels>` | English | `PHOTO_GALLERY_LABELS_KO` is exported |
| `injectStyles` | `boolean` | `true` | Set `false` to use your own CSS (`GALLERY_CSS` is exported as a starting point) |
| `className`, `style` | | | Applied to the dialog root |
| `zIndex` | `number` | `1300` | |
| `actions` | `ReactNode \| (index) => ReactNode` | | Extra controls in the top bar, left of the close button (e.g. "View post"). The `ehpg-action` class gives a pill button |
| `side` | `ReactNode` | | A panel that slides in on the right (e.g. the post a photo belongs to). The photo area narrows beside it; on screens up to 640px it covers the gallery. Keys and the wheel inside it do not change photos |
| `sideOpen` | `boolean` | `false` | Show the side panel |
| `onSideClose` | `() => void` | | `Esc` while the panel is open calls this instead of closing the gallery |
| `sideWidth` | `number \| string` | `420` | Panel width |

## Theming

Set CSS variables on the root through `style` or `className`:

```tsx
<PhotoGallery
    style={{ "--ehpg-accent": "#b8913f", "--ehpg-font": "Pretendard, sans-serif" } as React.CSSProperties}
    {...props}
/>
```

`--ehpg-bg` · `--ehpg-side-bg` · `--ehpg-fg` · `--ehpg-accent` · `--ehpg-button-bg` · `--ehpg-button-bg-hover` · `--ehpg-thumb-w` · `--ehpg-thumb-h` · `--ehpg-radius` · `--ehpg-font`

## Keeping fixed elements still

While open, the page scroll is locked on `<html>` and `<body>` gets right padding equal to the scrollbar that disappeared, so the page does not shift.
`position: fixed` elements are not moved by that padding — use the variable the gallery sets on `<html>` (`"0px"` when nothing changed):

```css
.site-header { position: fixed; left: 0; right: var(--ehpg-scrollbar-gap, 0px); }
```

## License

MIT
