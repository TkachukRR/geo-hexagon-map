import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
  output,
  untracked,
} from '@angular/core';

@Component({
  selector: 'app-color-filter',
  templateUrl: './color-filter.component.html',
  styleUrl: './color-filter.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ColorFilterComponent {
  readonly colors = input<string[]>([]);
  /** Names of the colors, e.g. magnitude bands; shown under the swatch when given. */
  readonly labels = input<ReadonlyMap<string, string>>(new Map());
  /** Hexagons in view per color, shown under each swatch. */
  readonly counts = input<ReadonlyMap<string, number>>(new Map());
  /** Colors (`#RRGGBB`, upper case) that start switched off when they appear, e.g. from the URL. */
  readonly initiallyHidden = input<ReadonlySet<string>>(new Set());
  readonly activeColorsChange = output<Set<string>>();

  /**
   * Follows the color list: a color that appears starts active (unless it is in
   * `initiallyHidden`), a color that disappears is
   * dropped, and the others keep their state (regions arrive one by one while loading).
   */
  readonly activeColors = linkedSignal<string[], Set<string>>({
    source: this.colors,
    computation: (colors, previous) => {
      const hidden = untracked(this.initiallyHidden);
      const startsActive = (color: string) => !hidden.has(color.toUpperCase());
      if (!previous) return new Set(colors.filter(startsActive));
      const known = new Set(previous.source);
      return new Set(
        colors.filter(color => (known.has(color) ? previous.value.has(color) : startsActive(color)))
      );
    },
  });

  toggle(color: string): void {
    const next = new Set(this.activeColors());
    if (next.has(color)) {
      next.delete(color);
    } else {
      next.add(color);
    }
    this.update(next);
  }

  selectAll(): void {
    this.update(new Set(this.colors()));
  }

  selectNone(): void {
    this.update(new Set());
  }

  private update(next: Set<string>): void {
    this.activeColors.set(next);
    this.activeColorsChange.emit(new Set(next));
  }
}
