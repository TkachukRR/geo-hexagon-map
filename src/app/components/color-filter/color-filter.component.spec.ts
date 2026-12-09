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
    component.activeColorsChange.subscribe((colors) => emitted.push(colors));
    fixture.detectChanges();
  });

  it('starts with every color active and renders one swatch per color', () => {
    expect([...component.activeColors()]).toEqual([
      '#aa0000',
      '#00bb00',
      '#0000cc',
    ]);
    expect(
      fixture.debugElement.queryAll(By.css('.color-filter__item')).length,
    ).toBe(3);
    expect(
      fixture.debugElement.queryAll(By.css('.color-filter__item--inactive'))
        .length,
    ).toBe(0);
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
      By.css('.color-filter__actions button'),
    );

    noneButton.nativeElement.click();
    fixture.detectChanges();
    expect(emitted.pop()!.size).toBe(0);
    expect(
      fixture.debugElement.queryAll(By.css('.color-filter__item--inactive'))
        .length,
    ).toBe(3);

    allButton.nativeElement.click();
    expect(emitted.pop()!.size).toBe(3);
  });
});
