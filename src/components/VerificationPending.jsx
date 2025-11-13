// src/components/VerificationPending.jsx
import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { LogOut, Clock, Shield } from 'lucide-react';

const VerificationPending = () => {
  const { user, logout, userRole, userVerified, userActive } = useAuth();

  return (
    <div className="verification-pending-container">
      <div className="verification-card">
        <div className="verification-icon-container">
          <Shield className="verification-icon" size={48} />
        </div>
        
        <h1 className="verification-title">
          Account Pending Verification
        </h1>
        
        <div className="verification-user-info">
          <p className="verification-greeting">
            Hello, <span className="verification-email">{user?.email}</span>
          </p>
          <p className="verification-message">
            Your account is currently being reviewed by our administrators.
          </p>
        </div>
        
        <div className="verification-status-box">
          <div className="verification-status-icon">
            <Clock size={20} />
          </div>
          <div className="verification-status-text">
            <p className="verification-status-title">Verification in Progress</p>
            <p className="verification-status-description">
              You will receive access to the system once an administrator approves your account. 
              This process typically takes 24-48 hours.
            </p>
          </div>
        </div>
        
        <div className="verification-actions">
          <button
            onClick={logout}
            className="verification-logout-button"
          >
            <LogOut size={18} />
            <span>Sign Out</span>
          </button>
          
          <p className="verification-help-text">
            Need help? Contact your system administrator.
          </p>
        </div>
        <div style={{marginTop:16, padding:12, borderTop:'1px solid #eee'}}>
          <strong>Debug:</strong>
          <div style={{fontSize:12, marginTop:8}}>
            <div><strong>id:</strong> {user?.id || '—'}</div>
            <div><strong>role (db):</strong> {userRole || '—'}</div>
            <div><strong>verified (db):</strong> {String(userVerified ?? '—')}</div>
            <div><strong>active (db):</strong> {String(userActive ?? '—')}</div>
            <div style={{marginTop:8}}>
              Open the <a href="#/debug">Admin Debug</a> page for full session + DB row details.
            </div>
            <div style={{marginTop:8,fontSize:12,color:'#666'}}>
              Note: the auth session can show <code>role: authenticated</code>. The app must
              read the profile from `public.users` (the DB values shown above). If those are
              empty, the profile SELECT likely failed or was blocked by RLS.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VerificationPending;