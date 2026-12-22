import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ListedQuakeModel } from '../../models/quake.model';
import { formatQuakeTime } from '../../utils/quake-time';

/** Below this width the open list would cover most of the map. */
const WIDE_SCREEN = 700;

/** The strongest earthquakes; choosing one asks the map to show it. */
@Component({
  selector: 'app-quake-list',
  templateUrl: './quake-list.component.html',
  styleUrl: './quake-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuakeListComponent {
  readonly quakes = input.required<readonly ListedQuakeModel[]>();
  readonly choose = output<ListedQuakeModel>();

  readonly startsOpen = innerWidth >= WIDE_SCREEN;
  readonly formatTime = formatQuakeTime;

  /** On a narrow screen the list closes, so the chosen quake is visible. */
  pick(quake: ListedQuakeModel, list: HTMLDetailsElement): void {
    if (innerWidth < WIDE_SCREEN) list.open = false;
    this.choose.emit(quake);
  }
}
