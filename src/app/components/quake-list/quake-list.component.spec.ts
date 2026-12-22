import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ListedQuakeModel } from '../../models/quake.model';
import { QuakeListComponent } from './quake-list.component';

const quakes: ListedQuakeModel[] = [
  {
    lat: 51,
    lng: 178,
    magnitude: 7,
    place: '80 km S of Adak, Alaska',
    time: Date.UTC(2026, 11, 1, 6, 30),
    color: '#8E0000',
  },
  { lat: 1, lng: 2, magnitude: 6.25, place: '', time: Date.UTC(2026, 11, 2), color: '#8E0000' },
];

describe('QuakeListComponent', () => {
  let fixture: ComponentFixture<QuakeListComponent>;

  function render(width: number): HTMLDetailsElement {
    vi.stubGlobal('innerWidth', width);
    fixture = TestBed.createComponent(QuakeListComponent);
    fixture.componentRef.setInput('quakes', quakes);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('details');
  }

  afterEach(() => vi.unstubAllGlobals());

  it('lists magnitude, place and time', () => {
    const items = [...render(1200).querySelectorAll('button')].map(item =>
      [...item.querySelectorAll('span')].map(part => part.textContent).filter(Boolean)
    );
    expect(items).toEqual([
      ['M7.0', '80 km S of Adak, Alaska', '1 Dec 2026, 06:30 UTC'],
      ['M6.3', 'Unknown place', '2 Dec 2026, 00:00 UTC'],
    ]);
  });

  it('starts open on a wide screen, stays open and emits the chosen quake', () => {
    const list = render(1920);
    const chosen = vi.fn();
    fixture.componentInstance.choose.subscribe(chosen);
    expect(list.open).toBe(true);

    list.querySelectorAll('button')[1].click();
    expect(chosen).toHaveBeenCalledExactlyOnceWith(quakes[1]);
    expect(list.open).toBe(true);
  });

  it('starts closed on a laptop and stays open after a choice', () => {
    const list = render(1366);
    expect(list.open).toBe(false);

    list.open = true;
    list.querySelector('button')!.click();
    expect(list.open).toBe(true);
  });

  it('starts closed on a phone and closes again after a choice', () => {
    const list = render(390);
    expect(list.open).toBe(false);

    list.open = true;
    list.querySelector('button')!.click();
    expect(list.open).toBe(false);
  });
});
