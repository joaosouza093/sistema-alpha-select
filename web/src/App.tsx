import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { Loading } from './components/ui';
import { AppLayout } from './layout/AppLayout';
import { LoginPage } from './pages/auth/LoginPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { AcceptInvitePage } from './pages/auth/AcceptInvitePage';
import { SignupPage } from './pages/auth/SignupPage';
import { ConfirmEmailPage } from './pages/auth/ConfirmEmailPage';
import { SignupsPage } from './pages/admin/SignupsPage';
import { BillingPage } from './pages/admin/BillingPage';
import { JobsPage } from './pages/public/JobsPage';
import { JobPage } from './pages/public/JobPage';
import { TalentPage } from './pages/public/TalentPage';
import { UnsubscribePage } from './pages/public/UnsubscribePage';
import { MyDataPage } from './pages/public/MyDataPage';
import { PrivacyPage } from './pages/admin/PrivacyPage';
import { MessagesPage } from './pages/admin/MessagesPage';
import { DashboardPage } from './pages/DashboardPage';
import { ReportsPage } from './pages/ReportsPage';
import { ProcessListPage } from './pages/processes/ProcessListPage';
import { ProcessPage } from './pages/processes/ProcessPage';
import { ApplicationPage } from './pages/applications/ApplicationPage';
import { CandidateListPage } from './pages/candidates/CandidateListPage';
import { CandidateFormPage } from './pages/candidates/CandidateFormPage';
import { CandidatePage } from './pages/candidates/CandidatePage';
import { ImportCandidatesPage } from './pages/candidates/ImportCandidatesPage';
import { CompaniesPage } from './pages/admin/CompaniesPage';
import { CompanyPage } from './pages/admin/CompanyPage';
import { FinancePage } from './pages/FinancePage';
import { CampaignsPage } from './pages/CampaignsPage';
import { StagesPage } from './pages/admin/StagesPage';
import { UsersPage } from './pages/admin/UsersPage';
import { AuditPage } from './pages/admin/AuditPage';
import { AccountPage } from './pages/AccountPage';
import { NotFoundPage } from './pages/NotFoundPage';

function RequireAuth({ children, alpha, admin, client, candidateAccess, notAn }: { children: ReactNode; alpha?: boolean; admin?: boolean; client?: boolean; candidateAccess?: boolean; notAn?: boolean }) {
  const { user, loading, isAlpha, isAdmin, isAnRecruiter } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/entrar" replace state={{ from: loc.pathname }} />;
  // Proteção de interface apenas; a autorização efetiva é feita no servidor e no banco.
  if ((admin && !isAdmin) || (alpha && !isAlpha) || (client && isAlpha) || (candidateAccess && !isAlpha && !isAnRecruiter) || (notAn && isAnRecruiter)) return <NotFoundPage />;
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/entrar" element={<LoginPage />} />
      <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
      <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
      <Route path="/convite" element={<AcceptInvitePage />} />
      <Route path="/cadastro" element={<SignupPage />} />
      <Route path="/confirmar-email" element={<ConfirmEmailPage />} />
      <Route path="/vagas" element={<JobsPage />} />
      <Route path="/vagas/:slug" element={<JobPage />} />
      <Route path="/trabalhe-conosco" element={<TalentPage />} />
      <Route path="/descadastrar" element={<UnsubscribePage />} />
      <Route path="/meus-dados" element={<MyDataPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="processos" element={<RequireAuth notAn><ProcessListPage /></RequireAuth>} />
        <Route path="processos/:id" element={<RequireAuth notAn><ProcessPage /></RequireAuth>} />
        <Route path="participacoes/:id" element={<RequireAuth notAn><ApplicationPage /></RequireAuth>} />
        <Route path="candidatos" element={<RequireAuth candidateAccess><CandidateListPage /></RequireAuth>} />
        <Route path="candidatos/novo" element={<RequireAuth candidateAccess><CandidateFormPage /></RequireAuth>} />
        <Route path="candidatos/importar" element={<RequireAuth admin><ImportCandidatesPage /></RequireAuth>} />
        <Route path="candidatos/:id" element={<RequireAuth candidateAccess><CandidatePage /></RequireAuth>} />
        <Route path="candidatos/:id/editar" element={<RequireAuth candidateAccess><CandidateFormPage /></RequireAuth>} />
        <Route path="comunicados" element={<RequireAuth alpha><CampaignsPage /></RequireAuth>} />
        <Route path="relatorios" element={<RequireAuth alpha><ReportsPage /></RequireAuth>} />
        <Route path="clientes" element={<RequireAuth admin><CompaniesPage /></RequireAuth>} />
        <Route path="clientes/:id" element={<RequireAuth admin><CompanyPage /></RequireAuth>} />
        <Route path="financeiro" element={<RequireAuth client><FinancePage /></RequireAuth>} />
        <Route path="etapas" element={<RequireAuth admin><StagesPage /></RequireAuth>} />
        <Route path="usuarios" element={<RequireAuth admin><UsersPage /></RequireAuth>} />
        <Route path="cadastros" element={<RequireAuth admin><SignupsPage /></RequireAuth>} />
        <Route path="cobrancas" element={<RequireAuth admin><BillingPage /></RequireAuth>} />
        <Route path="mensagens" element={<RequireAuth admin><MessagesPage /></RequireAuth>} />
        <Route path="privacidade" element={<RequireAuth admin><PrivacyPage /></RequireAuth>} />
        <Route path="auditoria" element={<RequireAuth admin><AuditPage /></RequireAuth>} />
        <Route path="conta" element={<AccountPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
