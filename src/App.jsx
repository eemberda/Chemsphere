import React, { useState, useEffect, useContext } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { Plus, Menu, X } from 'lucide-react';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import Sidebar from './components/Sidebar';
import ChemicalsList from './components/ChemicalsList';
import EquipmentList from './components/EquipmentList';
import DetailView from './components/DetailView';
import LogChemicalUsage from './components/LogChemicalUsage';
import LogUsageDetailView from './components/LogUsageDetailView';
import AuditLogs from './components/AuditLogs';
import ExpiredChemicals from './components/ExpiredChemicals';
import './App.css';
import { DatabaseContext } from './contexts/DatabaseContext';
import ErrorBoundary from './components/ErrorBoundary';
import UserManagement from './components/UserManagement';
import RouteGuard from './components/RouteGuard';
import Unauthorized from './pages/Unauthorized';
import VerificationPending from './components/VerificationPending';
import OpenedChemicals from './components/OpenedChemicals';
import AdminDebug from './components/AdminDebug';


// ✅ AuthCallback: handles Supabase OAuth redirect
function AuthCallback() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading) {
      if (user) {
        console.log('✅ OAuth successful, redirecting to dashboard');
        navigate('/dashboard', { replace: true });
      } else {
        console.log('❌ OAuth failed, redirecting to login');
        navigate('/login', { replace: true });
      }
    }
  }, [user, loading, navigate]);

  return (
    <div className="app-loading">
      <div className="spinner"></div>
      <p>Completing authentication...</p>
    </div>
  );
}

// ✅ Protected Route
function ProtectedRoute({ children }) {
  const { user, loading, isLockedOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="app-loading">
        <div className="spinner"></div>
        <p>Loading...</p>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  if (isLockedOut) return <VerificationPending />;
  return children;
}

// ✅ DashboardContent (unchanged except structure)
function DashboardContent() {
  const [activeSection, setActiveSection] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [currentView, setCurrentView] = useState('dashboard');
  const [selectedItem, setSelectedItem] = useState(null);
  const [selectedLog, setSelectedLog] = useState(null);
  const { user, userRole } = useAuth();
  const { chemicals, equipment, setChemicals, setEquipment, fetchChemicals, fetchEquipment } = useContext(DatabaseContext);

  useEffect(() => {
    if (fetchChemicals) fetchChemicals();
    if (fetchEquipment) fetchEquipment();
  }, [fetchChemicals, fetchEquipment]);

  const refreshData = async () => {
    if (fetchChemicals) await fetchChemicals();
    if (fetchEquipment) await fetchEquipment();
  };

  const renderContent = () => {
    switch (currentView) {
      case 'dashboard': return <Dashboard userRole={userRole} refreshData={refreshData} />;
      case 'chemicals': return <ChemicalsList setCurrentView={setCurrentView} userRole={userRole} refreshData={refreshData} />;
      case 'equipment': return <EquipmentList equipment={equipment} userRole={userRole} />;
      case 'expired-chemicals': return <ExpiredChemicals userRole={userRole} refreshData={refreshData} />;
      case 'opened-chemicals': return <OpenedChemicals userRole={userRole} refreshData={refreshData} />;
      case 'audit-logs': return <AuditLogs userRole={userRole} />;
      case 'users': return userRole === 'admin' ? <UserManagement /> : <Unauthorized />;
      default: return <Dashboard userRole={userRole} refreshData={refreshData} />;
    }
  };

  return (
    <div className="dashboard">
      <button className="mobile-menu-btn" onClick={() => setSidebarOpen(!sidebarOpen)}>
        {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
      </button>

      <Sidebar
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        activeSection={activeSection}
        setActiveSection={setActiveSection}
        user={user}
        userRole={userRole}
      />

      <main className="main-content">
        <header className="top-bar">
          {currentView === 'dashboard' && (
            <button className="add-btn" onClick={() => setCurrentView('log-usage')}>
              <Plus size={20} />
              Log Chemical Usage
            </button>
          )}
        </header>
        <div className="content-area">{renderContent()}</div>
      </main>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className="app-loading">
      <div className="spinner"></div>
      <p>Loading ChemSphere...</p>
    </div>
  );
}

// ✅ Clean Router — since Router is already in main.jsx
function App() {
  const { user, loading } = useAuth();

  return (
    <DatabaseProvider>
      <Router>
        <div className="app">
          <ErrorBoundary>
            <Routes>
              {/* Public route */}
              <Route 
                path="/login" 
                element={
                  !loading && user ? (
                    <Navigate to="/dashboard" replace />
                  ) : (
                    <Login />
                  )
                } 
              />
              
              {/* Auth callback route */}
              <Route 
                path="/auth/callback" 
                element={<AuthCallback />}
              />
              
              {/* Protected routes */}
              <Route 
                path="/dashboard/*" 
                element={
                  <ProtectedRoute>
                    <DashboardContent />
                  </ProtectedRoute>
                } 
              />
              
              <Route 
                path="/admin" 
                element={
                  <RouteGuard requireAdmin={true}>
                    <UserManagement />
                  </RouteGuard>
                } 
              />

              <Route path="/unauthorized" element={<Unauthorized />} />
              
              {/* Default route - use ProtectedRoute logic */}
              <Route 
                path="/" 
                element={
                  loading ? (
                    <LoadingScreen />
                  ) : user ? (
                    <Navigate to="/dashboard" replace />
                  ) : (
                    <Navigate to="/login" replace />
                  )
                } 
              />
              
              {/* Catch all */}
              <Route 
                path="*" 
                element={
                  loading ? (
                    <LoadingScreen />
                  ) : user ? (
                    <Navigate to="/dashboard" replace />
                  ) : (
                    <Navigate to="/login" replace />
                  )
                } 
              />
            </Routes>
          </ErrorBoundary>
        </div>
      </Router>
    </DatabaseProvider>
  );
}

export default App;
