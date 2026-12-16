import { provideHttpClient, withInterceptors, withXsrfConfiguration } from '@angular/common/http';
import {
  ApplicationConfig,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter } from '@angular/router';
import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';
import { providePrimeNG } from 'primeng/config';

import { authInterceptor } from './features/auth/auth.interceptor';
import { sincronizarSesionEntrePestanas } from './features/auth/sesion-entre-pestanas';
import { routes } from './app.routes';

// Aura con la escala primaria malva: tablas, paginador, selects y foco coinciden con styles/sistema/tokens.css.
// El resaltado es lila suave para que la página activa y las filas elegidas no sean bloques sólidos.
const TemaStockion = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#f2eff6',
      100: '#ebe6f1',
      200: '#d9d0e5',
      300: '#c4b6d7',
      400: '#9e87be',
      500: '#7a5aa6',
      600: '#705398',
      700: '#674d8a',
      800: '#5a4478',
      900: '#4c3a63',
      950: '#3c2f4c',
    },
    focusRing: {
      width: '3px',
      style: 'solid',
      color: '{primary.200}',
      offset: '1px',
    },
    formField: {
      borderRadius: '10px',
      paddingX: '0.875rem',
      paddingY: '0.7rem',
    },
    colorScheme: {
      light: {
        surface: {
          0: '#faf9fb',
          50: '#f6f4f8',
          100: '#f1eff4',
          200: '#e2dee8',
          300: '#cccacf',
          400: '#8d8496',
          500: '#6b6273',
          600: '#645c70',
          700: '#524a5c',
          800: '#3a3444',
          900: '#2f2a38',
          950: '#241f2c',
        },
        primary: {
          color: '{primary.500}',
          contrastColor: '#faf8fc',
          hoverColor: '{primary.600}',
          activeColor: '{primary.700}',
        },
        highlight: {
          background: '{primary.100}',
          focusBackground: '{primary.200}',
          color: '{primary.600}',
          focusColor: '{primary.700}',
        },
        formField: {
          borderColor: '#8d8496',
          hoverBorderColor: '#6b6273',
          focusBorderColor: '{primary.500}',
          color: '#3a3444',
          placeholderColor: '#6b6273',
        },
      },
    },
  },
});

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(
      withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
      withInterceptors([authInterceptor]),
    ),
    provideAppInitializer(sincronizarSesionEntrePestanas),
    provideAnimationsAsync(),
    providePrimeNG({
      license: 'eyJpZCI6IjljM2JjZWRmLWZmYjMtNDVhMC04NzNhLTRjMTRjNzUwOTYyYSIsInByb2R1Y3QiOiJwcmltZXVpIiwidGllciI6ImNvbW11bml0eSIsInR5cGUiOiJkZXYiLCJpYXQiOjE3ODkwNzIzNjYsImV4cCI6MTgyMDYwODM2Nn0.SlEtFpXk4FXnlfVrdQ4myvNICX4ix5crMKr29h6W2duqf9hMMb-31XJAlPyaAiAmsp2wkWLehCHb0YjETE8zAA',
      overlayAppendTo: 'body',
      translation: {
        firstDayOfWeek: 1,
        dayNames: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
        dayNamesShort: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'],
        dayNamesMin: ['D', 'L', 'M', 'M', 'J', 'V', 'S'],
        monthNames: [
          'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
          'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
        ],
        monthNamesShort: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
        chooseYear: 'Elegir año',
        chooseMonth: 'Elegir mes',
        chooseDate: 'Elegir fecha',
        prevMonth: 'Mes anterior',
        nextMonth: 'Mes siguiente',
        prevYear: 'Año anterior',
        nextYear: 'Año siguiente',
        prevDecade: 'Década anterior',
        nextDecade: 'Década siguiente',
        today: 'Hoy',
      },
      theme: {
        preset: TemaStockion,
        options: {
          darkModeSelector: '[data-theme="dark"]',
        },
      },
    }),
  ],
};
