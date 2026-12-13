// Router shell (build brief "Shared contracts → Routes"). Every screen is a lazy chunk in src/routes/.
import { ErrorBoundary, LocationProvider, Route, Router, lazy } from 'preact-iso';
import { Header } from './components/Header';
import { Footer } from './components/Footer';

const Home = lazy(() => import('./routes/home'));
const Match = lazy(() => import('./routes/match'));
const Login = lazy(() => import('./routes/auth/login'));
const Signup = lazy(() => import('./routes/auth/signup'));
const Forgot = lazy(() => import('./routes/auth/forgot'));
const Reset = lazy(() => import('./routes/auth/reset'));
const Callback = lazy(() => import('./routes/auth/callback'));
const Account = lazy(() => import('./routes/account'));
const Owner = lazy(() => import('./routes/owner'));
const Admin = lazy(() => import('./routes/admin/index'));
const AdminAgents = lazy(() => import('./routes/admin/agents/index'));
const HowItWorks = lazy(() => import('./routes/how-it-works'));
const ForBars = lazy(() => import('./routes/for-bars'));
const Resources = lazy(() => import('./routes/resources'));
const NotFound = lazy(() => import('./routes/not-found'));

export function App() {
  return (
    <LocationProvider>
      <div class="app">
      <Header />
      <ErrorBoundary>
        <Router>
          <Route path="/" component={Home} />
          <Route path="/match/:id" component={Match} />
          <Route path="/auth/login" component={Login} />
          <Route path="/auth/signup" component={Signup} />
          <Route path="/auth/forgot" component={Forgot} />
          <Route path="/auth/reset" component={Reset} />
          <Route path="/auth/callback" component={Callback} />
          <Route path="/account" component={Account} />
          <Route path="/owner" component={Owner} />
          <Route path="/admin" component={Admin} />
          <Route path="/admin/agents" component={AdminAgents} />
          <Route path="/how-it-works" component={HowItWorks} />
          <Route path="/for-bars" component={ForBars} />
          <Route path="/resources" component={Resources} />
          <Route default component={NotFound} />
        </Router>
      </ErrorBoundary>
      <Footer />
      </div>
    </LocationProvider>
  );
}
