const OPEN_BRACE = 123; // {
const CLOSE_BRACE = 125; // }
const OPEN_BRACKET = 91; // [
const CLOSE_BRACKET = 93; // ]
const QUOTE = 34; // "
const BACKSLASH = 92; // \

/**
 * Splits a GeoJSON FeatureCollection, arriving in chunks, into the JSON text of each feature
 * as soon as that feature is complete. The caller parses each one with JSON.parse, so the
 * first regions can be shown before the whole response has arrived.
 *
 * It tracks nesting depth and strings only; anything that is not inside the top-level
 * "features" array is skipped.
 */
export class FeatureStreamSplitter {
  private depth = 0;
  private inString = false;
  private escaped = false;
  /** The last complete string at depth 1, i.e. the most recent top-level key. */
  private topLevelKey = '';
  private keyStart = -1;
  private keyBuffer = '';
  private inFeatures = false;
  /** Text of a feature that started in an earlier chunk. */
  private pending = '';
  private featureStart = -1;

  /** Feeds the next chunk; returns the features completed in it. */
  push(chunk: string): string[] {
    const features: string[] = [];
    if (this.featureStart >= 0) this.featureStart = 0;
    if (this.keyStart >= 0) this.keyStart = 0;

    for (let i = 0; i < chunk.length; i++) {
      const code = chunk.charCodeAt(i);

      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (code === BACKSLASH) this.escaped = true;
        else if (code === QUOTE) {
          this.inString = false;
          if (this.keyStart >= 0) {
            this.topLevelKey = this.keyBuffer + chunk.slice(this.keyStart, i);
            this.keyStart = -1;
            this.keyBuffer = '';
          }
        }
        continue;
      }

      if (code === QUOTE) {
        this.inString = true;
        if (this.depth === 1) this.keyStart = i + 1;
      } else if (code === OPEN_BRACE || code === OPEN_BRACKET) {
        this.depth++;
        if (code === OPEN_BRACKET && this.depth === 2 && this.topLevelKey === 'features') {
          this.inFeatures = true;
        } else if (code === OPEN_BRACE && this.depth === 3 && this.inFeatures) {
          this.featureStart = i;
        }
      } else if (code === CLOSE_BRACE || code === CLOSE_BRACKET) {
        if (code === CLOSE_BRACE && this.depth === 3 && this.featureStart >= 0) {
          features.push(this.pending + chunk.slice(this.featureStart, i + 1));
          this.pending = '';
          this.featureStart = -1;
        } else if (code === CLOSE_BRACKET && this.depth === 2) {
          this.inFeatures = false;
        }
        this.depth--;
      }
    }

    if (this.featureStart >= 0) this.pending += chunk.slice(this.featureStart);
    if (this.keyStart >= 0) this.keyBuffer += chunk.slice(this.keyStart);
    return features;
  }
}

/** FNV-1a 32-bit hash, fed chunk by chunk: a cheap fingerprint of a response for the cache key. */
export class Fnv1aHash {
  private hash = 0x811c9dc5;
  private length = 0;

  update(chunk: string): void {
    let hash = this.hash;
    for (let i = 0; i < chunk.length; i++) {
      hash ^= chunk.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    this.hash = hash;
    this.length += chunk.length;
  }

  /** Hash and length, e.g. "3f2a91c0-19155552". */
  digest(): string {
    return `${(this.hash >>> 0).toString(16).padStart(8, '0')}-${this.length}`;
  }
}
