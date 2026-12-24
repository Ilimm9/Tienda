import { AfterViewInit, Component, DestroyRef, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { gsap } from 'gsap';

import { AuthMode, AuthTransitionService } from '../auth-transition.service';

const CONTENIDO = '.auth-shell__copy, .auth-shell__form';

@Component({
  selector: 'app-auth-shell',
  imports: [RouterLink, RouterOutlet],
  templateUrl: './auth-shell.component.html',
  styleUrl: './auth-shell.component.css',
})
export class AuthShellComponent implements AfterViewInit {
  private readonly router = inject(Router);
  private readonly transition = inject(AuthTransitionService);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('brandLogo', { read: ElementRef })
  private readonly brandLogo!: ElementRef<HTMLElement>;

  readonly mode = signal<AuthMode>(this.modeFromUrl(this.router.url));
  readonly titulo = signal(this.tituloActual());
  /** Oculta el formulario hasta su primera aparición, para que no parpadee antes de la animación. */
  readonly introActive = signal(true);
  private transitioning = false;

  constructor() {
    const requestSubscription = this.transition.requests$.subscribe((mode) => this.switchMode(mode));
    const navigationSubscription = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        const nextMode = this.modeFromUrl(event.urlAfterRedirects);
        if (!this.transitioning && nextMode !== this.mode()) this.mode.set(nextMode);
        this.titulo.set(this.tituloActual());
      });

    this.destroyRef.onDestroy(() => {
      requestSubscription.unsubscribe();
      navigationSubscription.unsubscribe();
      this.stopLogoMotion();
    });
  }

  ngAfterViewInit(): void {
    this.introActive.set(false);
    if (this.shouldReduceMotion()) return;
    this.revealContent();
  }

  /** Login y registro comparten el panel de marca: solo cambia el formulario, que vuelve a aparecer suave. */
  private switchMode(mode: AuthMode): void {
    if (mode === this.mode() || this.transitioning) return;
    const animate = !this.shouldReduceMotion();
    const content = gsap.utils.toArray<HTMLElement>(CONTENIDO);
    if (animate) gsap.set(content, { autoAlpha: 0 });

    this.transitioning = true;
    void this.router.navigate([mode === 'login' ? '/login' : '/registro']).then((navigated) => {
      if (navigated) this.mode.set(mode);
      if (!animate) {
        this.transitioning = false;
        return;
      }
      this.revealContent(() => (this.transitioning = false));
    });
  }

  /** Título de la pantalla activa, declarado en `data.titulo` de su ruta. */
  private tituloActual(): string {
    let ruta: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    let titulo = '';
    while (ruta) {
      titulo = (ruta.data['titulo'] as string | undefined) ?? titulo;
      ruta = ruta.firstChild;
    }
    return titulo || 'Iniciar sesión';
  }

  private modeFromUrl(url: string): AuthMode {
    return url.startsWith('/registro') ? 'registro' : 'login';
  }

  private shouldReduceMotion(): boolean {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  private revealContent(onComplete?: () => void): void {
    const content = gsap.utils.toArray<HTMLElement>(CONTENIDO);
    const logo = this.brandLogo.nativeElement;
    gsap.killTweensOf(content);
    this.stopLogoMotion();

    gsap
      .timeline({
        onComplete: () => {
          this.startLogoFloat();
          onComplete?.();
        },
      })
      .fromTo(content, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.28, ease: 'power2.out', stagger: 0.03 }, 0)
      .fromTo(
        logo,
        { scale: 0.72, y: -12, rotation: -10, transformOrigin: '50% 50%' },
        { scale: 1, y: 0, rotation: 0, duration: 0.42, ease: 'back.out(1.7)' },
        0,
      );
  }

  private startLogoFloat(): void {
    gsap.to(this.brandLogo.nativeElement, {
      y: -2,
      rotation: 1.25,
      duration: 1.7,
      delay: 0.35,
      ease: 'sine.inOut',
      repeat: -1,
      yoyo: true,
    });
  }

  private stopLogoMotion(): void {
    const logo = this.brandLogo?.nativeElement;
    if (!logo) return;
    gsap.killTweensOf(logo);
    gsap.set(logo, { clearProps: 'transform' });
  }
}
