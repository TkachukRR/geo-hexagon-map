import { FeatureStreamSplitter, Fnv1aHash } from './feature-stream';

const feature = (id: number, extra = '') =>
  `{"type":"Feature","properties":{"ID":${id},"COLOR_HEX":"ff0000"${extra}},"geometry":{"type":"MultiPolygon","coordinates":[[[[0,0],[1,0],[1,1],[0,0]]]]}}`;

const collection = (...features: string[]) =>
  `{"type":"FeatureCollection","name":"x","crs":{"type":"name","properties":{"name":"EPSG:3857"}},"features":[${features.join(',')}],"bbox":[0,0,1,1]}`;

function split(text: string, chunkSize: number): string[] {
  const splitter = new FeatureStreamSplitter();
  const out: string[] = [];
  for (let i = 0; i < text.length; i += chunkSize) {
    out.push(...splitter.push(text.slice(i, i + chunkSize)));
  }
  return out;
}

describe('FeatureStreamSplitter', () => {
  const text = collection(feature(1), feature(2), feature(3));

  it.each([1, 2, 7, 64, 100_000])(
    'returns every feature in order with %d-character chunks',
    size => {
      expect(split(text, size).map(f => JSON.parse(f).properties.ID)).toEqual([1, 2, 3]);
    }
  );

  it('returns a feature as soon as its closing brace arrives', () => {
    const splitter = new FeatureStreamSplitter();
    const end = text.indexOf(feature(1)) + feature(1).length;

    expect(splitter.push(text.slice(0, end - 1))).toEqual([]);
    expect(splitter.push(text.slice(end - 1, end))).toEqual([feature(1)]);
  });

  it('ignores braces, brackets and quotes inside strings', () => {
    const tricky = feature(1, ',"NAME":"a } ] { [ \\" \\\\"');
    expect(split(collection(tricky, feature(2)), 5)).toEqual([tricky, feature(2)]);
  });

  it('ignores objects outside the "features" array', () => {
    const text = `{"crs":{"features":[{"ID":0}]},"features":[${feature(1)}],"extra":[{"a":1}]}`;
    expect(split(text, 3).map(f => JSON.parse(f).properties.ID)).toEqual([1]);
  });

  it('handles a key split across chunks', () => {
    expect(split(collection(feature(1)), 1)).toHaveLength(1);
  });

  it('returns nothing for an empty collection', () => {
    expect(split(collection(), 4)).toEqual([]);
  });
});

describe('Fnv1aHash', () => {
  const digest = (...chunks: string[]) => {
    const hash = new Fnv1aHash();
    chunks.forEach(chunk => hash.update(chunk));
    return hash.digest();
  };

  it('does not depend on how the text is chunked', () => {
    expect(digest('hello ', 'world')).toBe(digest('hello world'));
  });

  it('changes with the content and includes the length', () => {
    expect(digest('hello world')).not.toBe(digest('hello world!'));
    expect(digest('abc')).toMatch(/^[0-9a-f]{8}-3$/);
  });

  it('matches the FNV-1a reference value', () => {
    // FNV-1a 32-bit of "a" is 0xe40c292c.
    expect(digest('a')).toBe('e40c292c-1');
  });
});
