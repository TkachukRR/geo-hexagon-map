import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
  output,
} from '@angular/core';

@Component({
  selector: 'app-color-filter',
  templateUrl: './color-filter.component.html',
  styleUrl: './color-filter.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ColorFilterComponent {
  readonly colors = input<string[]>([]);
  readonly activeColorsChange = output<Set<string>>();

  /** Resets to "all active" whenever a new list of colors arrives. */
  readonly activeColors = linkedSignal(() => new Set(this.colors()));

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
