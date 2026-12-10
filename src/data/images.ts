// Screenshots of the work, resolved at build time.
import type { ImageMetadata } from 'astro';

const files = import.meta.glob<{ default: ImageMetadata }>('../assets/work/*.jpg', { eager: true });
export const workImage = (name: string) => files[`../assets/work/${name}.jpg`]?.default;
