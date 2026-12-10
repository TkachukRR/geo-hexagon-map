import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

const COLLAPSED_KEY = 'geo-hexagon-map:info-collapsed';

/**
 * The panel above the map: what the map shows, in one to three lines, and the live status
 * (projected content). It collapses to its title row; the choice is remembered.
 */
@Component({
  selector: 'app-info-panel',
  templateUrl: './info-panel.component.html',
  styleUrl: './info-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InfoPanelComponent {
  readonly heading = input.required<string>();
  readonly text = input('');
  readonly link = input('');
  readonly linkText = input('');

  readonly collapsed = signal(readCollapsed());

  toggle(): void {
    const collapsed = !this.collapsed();
    this.collapsed.set(collapsed);
    try {
      localStorage.setItem(COLLAPSED_KEY, String(collapsed));
    } catch {
      // Storage can be unavailable (private mode); the panel still works for this visit.
    }
  }
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}
