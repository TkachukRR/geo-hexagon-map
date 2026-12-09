import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  ChangeDetectionStrategy,
} from '@angular/core';
import { NgClass } from '@angular/common';

@Component({
  selector: 'app-color-filter',
  imports: [NgClass],
  templateUrl: './color-filter.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./color-filter.component.scss'],
})
export class ColorFilterComponent implements OnChanges {
  @Input() colors: string[] = [];
  @Output() activeColorsChange = new EventEmitter<Set<string>>();

  activeColors = new Set<string>();

  ngOnChanges(): void {
    this.activeColors = new Set(this.colors);
  }

  toggle(color: string): void {
    this.activeColors.has(color)
      ? this.activeColors.delete(color)
      : this.activeColors.add(color);

    this.emit();
  }

  selectAll(): void {
    this.activeColors = new Set(this.colors);
    this.emit();
  }

  selectNone(): void {
    this.activeColors.clear();
    this.emit();
  }

  private emit(): void {
    this.activeColorsChange.emit(new Set(this.activeColors));
  }
}
