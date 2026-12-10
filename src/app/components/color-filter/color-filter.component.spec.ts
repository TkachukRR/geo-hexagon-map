import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ColorFilterComponent } from './color-filter.component';

describe('ColorFilterComponent', () => {
  let fixture: ComponentFixture<ColorFilterComponent>;
  let component: ColorFilterComponent;
  let emitted: Set<string>[];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ColorFilterComponent] });
    fixture = TestBed.createComponent(ColorFilterComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('colors', ['#aa0000', '#00bb00', '#0000cc']);
    emitted = [];
    component.activeColorsChange.subscribe(colors => emitted.push(colors));
    fixture.detectChanges();
  });

  it('starts with every color active and renders one swatch per color', () => {
    expect([...component.activeColors()]).toEqual(['#aa0000', '#00bb00', '#0000cc']);
    expect(fixture.debugElement.queryAll(By.css('.color-filter__item')).length).toBe(3);
    expect(fixture.debugElement.queryAll(By.css('.color-filter__item--inactive')).length).toBe(0);
  });

  it('toggle switches a color off and on again and emits a copy of the active set', () => {
    component.toggle('#00bb00');
    expect([...emitted[0]]).toEqual(['#aa0000', '#0000cc']);
    expect(emitted[0]).not.toBe(component.activeColors());

    component.toggle('#00bb00');
    expect(emitted[1].has('#00bb00')).toBe(true);
  });

  it('None clears every color and All restores them', () => {
    const [allButton, noneButton] = fixture.debugElement.queryAll(
      By.css('.color-filter__actions button')
    );

    noneButton.nativeElement.click();
    fixture.detectChanges();
    expect(emitted.pop()!.size).toBe(0);
    expect(fixture.debugElement.queryAll(By.css('.color-filter__item--inactive')).length).toBe(3);

    allButton.nativeElement.click();
    expect(emitted.pop()!.size).toBe(3);
  });

  it('keeps the state of known colors when new colors arrive, and starts new ones active', () => {
    component.toggle('#00bb00');
    fixture.componentRef.setInput('colors', ['#aa0000', '#00bb00', '#0000cc', '#dddddd']);
    fixture.detectChanges();

    expect([...component.activeColors()].sort()).toEqual(['#0000cc', '#aa0000', '#dddddd']);
  });

  it('drops colors that disappear from the list', () => {
    fixture.componentRef.setInput('colors', ['#aa0000']);
    fixture.detectChanges();

    expect([...component.activeColors()]).toEqual(['#aa0000']);
  });

  it('toggles a color when its swatch is clicked and reflects it in aria-pressed', () => {
    const swatch = fixture.debugElement.queryAll(By.css('.color-filter__item'))[0];

    swatch.nativeElement.click();
    fixture.detectChanges();

    expect(swatch.nativeElement.getAttribute('aria-pressed')).toBe('false');
    expect(emitted.pop()!.has('#aa0000')).toBe(false);
  });

  it('shows the number of hexagons in view under each swatch', () => {
    fixture.componentRef.setInput(
      'counts',
      new Map([
        ['#aa0000', 12],
        ['#0000cc', 3],
      ])
    );
    fixture.detectChanges();

    const items = fixture.debugElement.queryAll(By.css('.color-filter__item'));
    const counts = items.map(item => item.nativeElement.textContent.trim());
    expect(counts).toEqual(['12', '0', '3']);
    expect(items[0].nativeElement.getAttribute('aria-label')).toBe(
      'Show regions of color #aa0000, 12 hexagons in view'
    );
  });

  it('shows a label per color when given, e.g. a magnitude band', () => {
    fixture.componentRef.setInput('labels', new Map([['#aa0000', 'M6+']]));
    fixture.detectChanges();

    const [first, second] = fixture.debugElement.queryAll(By.css('.color-filter__item'));
    expect(first.nativeElement.querySelector('.color-filter__label').textContent).toBe('M6+');
    expect(first.nativeElement.getAttribute('aria-label')).toBe('Show M6+, 0 hexagons in view');
    expect(second.nativeElement.querySelector('.color-filter__label')).toBeNull();
  });
});
