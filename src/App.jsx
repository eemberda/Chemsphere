// App.jsx - Fixed version
import React, { useState, useEffect, useContext } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { Plus, Menu, X } from 'lucide-react';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import Sidebar from './components/Sidebar';
import ChemicalsList from './components/ChemicalsList';
import EquipmentList from './components/EquipmentList';
import DetailView from './components/DetailView';
import LogChemicalUsage from './components/LogChemicalUsage';
import LogUsageDetailView from './components/LogUsageDetailView'; // Add this import
import AuditLogs from './components/AuditLogs';
import ExpiredChemicals from './components/ExpiredChemicals';
import './App.css';
import { DatabaseProvider, DatabaseContext } from './contexts/DatabaseContext';
import ErrorBoundary from './components/ErrorBoundary';
import UserManagement from './components/UserManagement';
import RouteGuard from './components/RouteGuard';
import Unauthorized from './pages/Unauthorized';
import VerificationPending from './components/VerificationPending';
import OpenedChemicals from './components/OpenedChemicals';
import TestCRUD from './components/TestCRUD';

// AuthCallback component for handling OAuth redirects
function AuthCallback() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  useEffect(() => {
    // Just wait for the auth context to process the OAuth callback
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

// Protected Route wrapper that waits for auth to be ready
function ProtectedRoute({ children }) {
  const { user, loading, userVerified, userActive } = useAuth();
  const location = useLocation();

  console.log('🛡️ ProtectedRoute check:', { 
    user: user?.email, 
    loading, 
    userVerified,
    userActive,
    path: location.pathname 
  });

  // Still loading - show loading screen
  if (loading) {
    console.log('⏳ Auth still loading...');
    return (
      <div className="app-loading">
        <div className="spinner"></div>
        <p>Loading...</p>
      </div>
    );
  }

  // Not authenticated - redirect to login
  if (!user) {
    console.log('❌ No user, redirecting to login');
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // User is not verified or not active - show verification pending
  if (!userVerified || !userActive) {
    console.log('🔒 User not verified or not active:', { userVerified, userActive });
    return <VerificationPending />;
  }

  // All good - render children
  console.log('✅ User authenticated and verified');
  return children;
}

// Main Dashboard Component
function DashboardContent() {
  const [searchParams, setSearchParams] = useSearchParams();
  
  // Initialize state from URL params
  const [activeSection, setActiveSection] = useState(() => {
    return searchParams.get('section') || 'dashboard';
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [currentView, setCurrentView] = useState(() => {
    return searchParams.get('view') || 'dashboard';
  });
  const [selectedItem, setSelectedItem] = useState(null);
  const [selectedLog, setSelectedLog] = useState(null); // Add state for selected log
  const { user, userRole } = useAuth();

  const { 
    chemicals, 
    equipment, 
    setEquipment
  } = useContext(DatabaseContext);

  // Initialize view from URL on mount only
  useEffect(() => {
    const urlView = searchParams.get('view');
    const urlSection = searchParams.get('section');
    
    if (urlView && urlView !== currentView) {
      setCurrentView(urlView);
    }
    if (urlSection && urlSection !== activeSection) {
      setActiveSection(urlSection);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run on mount

  // Update URL when state changes (but not from URL changes)
  useEffect(() => {
    const urlView = searchParams.get('view');
    const urlSection = searchParams.get('section');
    
    // Only update if values actually changed
    if (urlView !== currentView || urlSection !== activeSection) {
      const params = new URLSearchParams(searchParams);
      params.set('view', currentView);
      params.set('section', activeSection);
      setSearchParams(params, { replace: true });
    }
  }, [currentView, activeSection]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const sectionToViewMap = {
      'dashboard': 'dashboard',
      'chemicals': 'chemicals',
      'stock': 'chemicals',
      'expired': 'expired-chemicals',
      'opened': 'opened-chemicals',
      'equipment': 'equipment',
      'usage': 'log-usage',
      'audit': 'audit-logs',
      'users': 'users'
    };

    if (sectionToViewMap[activeSection]) {
      setCurrentView(sectionToViewMap[activeSection]);
    }
  }, [activeSection]);

  // Add function to handle log detail view
  const handleViewLogDetail = (log) => {
    setSelectedLog(log);
    setCurrentView('log-detail');
  };

  const updateEquipmentList = (updatedEquipment) => {
    setEquipment(updatedEquipment);
  };

  const handleSetCurrentView = (view) => {
    setCurrentView(view);
    const viewToSectionMap = {
      'dashboard': 'dashboard',
      'chemicals': 'chemicals',
      'equipment': 'equipment',
      'log-usage': 'usage',
      'log-detail': 'usage', // Add mapping for log detail view
      'audit-logs': 'audit',
      'expired-chemicals': 'expired',
      'opened-chemicals': 'opened',
      'users': 'users'
    };
    
    if (viewToSectionMap[view]) {
      setActiveSection(viewToSectionMap[view]);
    }
  };

  const handleSetSelectedItem = (item) => {
    setSelectedItem(item);
    handleSetCurrentView('detail');
  };

  const renderContent = () => {
    switch (currentView) {
      case 'dashboard':
        return (
          <Dashboard 
            userRole={userRole}
          />
        );

      case 'chemicals':
        return (
          <ChemicalsList
            setSelectedItem={(item) => handleSetSelectedItem(item, 'chemicals')}
            setCurrentView={handleSetCurrentView}
            userRole={userRole}
          />
        );

      case 'equipment':
        return (
          <EquipmentList
            equipment={equipment}
            setSelectedItem={(item) => handleSetSelectedItem(item, 'equipment')}
            setCurrentView={handleSetCurrentView}
            userRole={userRole}
            updateEquipment={updateEquipmentList}
          />
        );

      case 'detail':
        return (
          <DetailView
            selectedItem={selectedItem}
            setCurrentView={handleSetCurrentView}
            userRole={userRole}
            chemicals={chemicals}
            equipment={equipment}
          />
        );

      case 'log-usage':
        return (
          <LogChemicalUsage
            setCurrentView={handleSetCurrentView}
            userRole={userRole}
            onViewLogDetail={handleViewLogDetail} // Pass the handler
          />
        );

      case 'log-detail': // Add this case for log detail view
        return (
          <LogUsageDetailView
            selectedLog={selectedLog}
            setCurrentView={handleSetCurrentView}
            userRole={userRole}
          />
        );

      case 'audit-logs':
        return (
          <AuditLogs
            setCurrentView={handleSetCurrentView}
            userRole={userRole}
          />
        );

      case 'expired-chemicals':
        return (
          <ExpiredChemicals 
            setSelectedItem={(item) => handleSetSelectedItem(item, 'expired-chemicals')}
            setCurrentView={setCurrentView}
            userRole={userRole}
          />
        );

        case 'opened-chemicals':
          return (
            <OpenedChemicals 
              setCurrentView={handleSetCurrentView}
              userRole={userRole}
            />
          );

      case 'users':
        if (userRole !== 'admin') {
          return (
            <div className="p-6">
              <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">
                Access denied. Admin privileges required.
              </div>
            </div>
          );
        }
        return <UserManagement />;

      default:
        return (
          <div className="dashboard-grid">
            {/* Default dashboard content */}
          </div>
        );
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
            <>
              <button className="add-btn" onClick={() => handleSetCurrentView('log-usage')}>
                <Plus size={20} />
                Log Chemical Usage
              </button>
            </>
          )}
        </header>

        <div className="content-area">
          {renderContent()}
        </div>
      </main>
    </div>
  );
}

// Loading Component
function LoadingScreen() {
  return (
    <div className="app-loading">
      <div className="spinner"></div>
      <p>Loading ChemSphere...</p>
    </div>
  );
}

// Main App Component with Routing
function App() {
  const { user, loading } = useAuth();

  console.log('🎯 App render - User:', user?.email, 'Loading:', loading);

  // IMPORTANT: Don't show loading screen - let routes handle it
  // This prevents the flash and routing issues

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
              
              <Route 
                path="/test-crud" 
                element={
                  <ProtectedRoute>
                    <TestCRUD />
                  </ProtectedRoute>
                } 
              />
              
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