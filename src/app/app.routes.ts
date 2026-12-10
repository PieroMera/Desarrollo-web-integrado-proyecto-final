import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/guards/auth.guard';
import { LoginComponent } from './features/auth/login/login.component';
import { ForgotPasswordComponent } from './features/auth/forgot-password/forgot-password.component';
import { ResetPasswordComponent } from './features/auth/reset-password/reset-password.component';
import { DashboardLayoutComponent } from './layout/dashboard/dashboard-layout.component';
import { DashboardHomeComponent } from './features/dashboard-home/dashboard-home.component';
import { AlumnosComponent } from './features/alumnos/alumnos.component';
import { DocentesComponent } from './features/docentes/docentes.component';
import { ApoderadosComponent } from './features/apoderados/apoderados.component';
import { CursosComponent } from './features/cursos/cursos.component';
import { AulasComponent } from './features/aulas/aulas.component';
import { MatriculasComponent } from './features/matriculas/matriculas.component';
import { PagosComponent } from './features/pagos/pagos.component';
import { MisPagosComponent } from './features/pagos/mis-pagos.component';
import { ReportePagosComponent } from './features/pagos/reporte-pagos.component';
import { CalificacionesComponent } from './features/calificaciones/calificaciones.component';
import { AsistenciasComponent } from './features/asistencias/asistencias.component';
import { UsuariosComponent } from './features/usuarios/usuarios.component';
import { PerfilComponent } from './features/perfil/perfil.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  { path: 'forgot-password', component: ForgotPasswordComponent },
  { path: 'reset-password', component: ResetPasswordComponent },
  {
    path: 'dashboard',
    component: DashboardLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: 'home', component: DashboardHomeComponent },
      { path: 'perfil', component: PerfilComponent },
      { path: 'alumnos', component: AlumnosComponent },
      {
        path: 'docentes',
        component: DocentesComponent,
        canActivate: [roleGuard(['ADMIN', 'DIRECTOR'])]
      },
      {
        path: 'apoderados',
        component: ApoderadosComponent,
        canActivate: [roleGuard(['ADMIN', 'DIRECTOR'])]
      },
      {
        path: 'usuarios',
        component: UsuariosComponent,
        canActivate: [roleGuard(['ADMIN'])]
      },
      {
        path: 'cursos',
        component: CursosComponent,
        canActivate: [roleGuard(['ADMIN', 'DIRECTOR', 'DOCENTE'])]
      },
      {
        path: 'aulas',
        component: AulasComponent,
        canActivate: [roleGuard(['ADMIN', 'DIRECTOR', 'DOCENTE'])]
      },
      {
        path: 'matriculas',
        component: MatriculasComponent,
        canActivate: [roleGuard(['ADMIN', 'DIRECTOR'])]
      },
      {
        path: 'matriculas/:matriculaId/pagos',
        component: PagosComponent,
        canActivate: [roleGuard(['ADMIN', 'DIRECTOR', 'APODERADO'])]
      },
      {
        path: 'pagos',
        component: MisPagosComponent,
        canActivate: [roleGuard(['APODERADO'])]
      },
      {
        path: 'reporte-pagos',
        component: ReportePagosComponent,
        canActivate: [roleGuard(['ADMIN', 'DIRECTOR'])]
      },
      {
        path: 'calificaciones',
        component: CalificacionesComponent,
        canActivate: [roleGuard(['ADMIN', 'DOCENTE'])]
      },
      {
        path: 'asistencias',
        component: AsistenciasComponent,
        canActivate: [roleGuard(['ADMIN', 'DOCENTE'])]
      },
      { path: '', redirectTo: 'home', pathMatch: 'full' }
    ]
  },
  { path: '', redirectTo: '/login', pathMatch: 'full' },
  { path: '**', redirectTo: '/login' }
];