import { Directive, effect, ElementRef, inject, input, Renderer2 } from '@angular/core';

@Directive({
  selector: '[appFlashOnChange]',
})
export class FlashOnChangeDirective {
  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly renderer = inject(Renderer2);

  readonly appFlashOnChange = input<number>(0);
  private lastStamp = 0;
  private clearTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const stamp = this.appFlashOnChange();
      if (stamp > 0 && stamp !== this.lastStamp) {
        this.lastStamp = stamp;
        this.triggerFlash();
      }
    });
  }

  private triggerFlash(): void {
    const host = this.el.nativeElement;
    this.renderer.removeClass(host, 'status-flash');
    void host.offsetWidth;
    this.renderer.addClass(host, 'status-flash');

    if (this.clearTimer) clearTimeout(this.clearTimer);
    this.clearTimer = setTimeout(() => {
      this.renderer.removeClass(host, 'status-flash');
    }, 900);
  }
}
