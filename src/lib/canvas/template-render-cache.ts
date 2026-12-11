type RenderedTemplate = { richText: string; text: string };

/** Normalizing a table clones its cells. Reuse equivalent rendered content,
 * while bounding both retained strings and the number of entries. */
export class TemplateRenderCache {
  private entries = new Map<string, { value: RenderedTemplate; size: number }>();
  private size = 0;
  private environment: unknown;

  constructor(private maxEntries = 256, private maxCharacters = 2_000_000) {}

  render(key: string, environment: unknown, produce: () => RenderedTemplate): RenderedTemplate {
    // The server's conservative HTML fallback and the browser's DOM parser
    // deliberately have different serialization behavior.
    if (this.environment !== environment) {
      this.entries.clear();
      this.size = 0;
      this.environment = environment;
    }
    const cached = this.entries.get(key);
    if (cached) {
      this.entries.delete(key);
      this.entries.set(key, cached);
      return { ...cached.value };
    }
    const value = produce();
    const size = key.length + value.richText.length + value.text.length;
    if (size <= this.maxCharacters && this.maxEntries > 0) {
      while (this.entries.size >= this.maxEntries || this.size + size > this.maxCharacters) {
        const oldest = this.entries.keys().next().value!;
        this.size -= this.entries.get(oldest)!.size;
        this.entries.delete(oldest);
      }
      this.entries.set(key, { value: { ...value }, size });
      this.size += size;
    }
    return value;
  }
}
