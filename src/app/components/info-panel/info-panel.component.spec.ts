import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InfoPanelComponent } from './info-panel.component';

describe('InfoPanelComponent', () => {
  let fixture: ComponentFixture<InfoPanelComponent>;
  const element = () => fixture.nativeElement as HTMLElement;
  const toggle = () => element().querySelector<HTMLButtonElement>('.info-panel__toggle')!;
  const body = () => element().querySelector<HTMLElement>('.info-panel__body')!;

  function create(): void {
    fixture = TestBed.createComponent(InfoPanelComponent);
    fixture.componentRef.setInput('heading', 'Earthquakes');
    fixture.componentRef.setInput('text', 'What the map shows.');
    fixture.componentRef.setInput('link', 'https://example.org/');
    fixture.componentRef.setInput('linkText', 'Source');
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [InfoPanelComponent] });
  });

  it('shows the heading, the description and the source link', () => {
    create();
    expect(element().querySelector('h1')?.textContent).toBe('Earthquakes');
    expect(
      element().querySelector('.info-panel__text')?.textContent?.replace(/\s+/g, ' ').trim()
    ).toBe('What the map shows. Source: Source');
    expect(element().querySelector('a')?.getAttribute('href')).toBe('https://example.org/');
    expect(body().hidden).toBe(false);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
  });

  it('collapses to the title row and remembers it', () => {
    create();
    toggle().click();
    fixture.detectChanges();

    expect(body().hidden).toBe(true);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().getAttribute('aria-label')).toBe('Show description');

    fixture.destroy();
    create();
    expect(body().hidden).toBe(true);

    toggle().click();
    fixture.detectChanges();
    expect(body().hidden).toBe(false);
    expect(localStorage.getItem('geo-hexagon-map:info-collapsed')).toBe('false');
  });

  it('still works when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    create();
    toggle().click();
    fixture.detectChanges();
    expect(body().hidden).toBe(true);
    vi.restoreAllMocks();
  });
});
