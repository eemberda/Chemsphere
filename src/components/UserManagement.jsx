import React, { useState, useEffect } from 'react';
import { userService } from '../services/userService';
import { auditService } from '../services/auditService';
import { supabase } from '../lib/supabase/supabaseClient';
import DeleteConfirmationModal from './DeleteConfirmationModal';

const UserManagement = () => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState(null);
  const [activeTab, setActiveTab] = useState('verified'); // 'verified' or 'pending'
  const [currentUser, setCurrentUser] = useState(null); // Add current user state

  useEffect(() => {
    // Restore cached users to avoid loader flicker on tab changes
    try {
      const cached = sessionStorage.getItem('cachedUsers');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) setUsers(parsed);
      }
    } catch (e) {
      // ignore parse errors
      console.error('Failed to parse cached users:', e);
    }

    loadUsers();
    loadCurrentUser(); // Load current user info
  }, []);

  const loadUsers = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await userService.getAll();
      setUsers(data);
      try {
        sessionStorage.setItem('cachedUsers', JSON.stringify(data));
      } catch (e) {
        console.warn('Failed to write cached users:', e);
      }
    } catch (err) {
      setError('Failed to load users: ' + err.message);
      console.error('Load users error:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadCurrentUser = async () => {
    try {
      // Assuming you have a method to get current user info
      const user = await userService.getCurrentUser();
      setCurrentUser(user);
    } catch (err) {
      console.error('Failed to load current user:', err);
    }
  };

  // Set up real-time subscription for user profile changes
  useEffect(() => {
    console.log('Setting up real-time subscription for UserManagement...');

    const subscription = supabase
      .channel('user-profiles-realtime')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_profiles'
        },
        (payload) => {
          console.log('User profile change detected:', payload.eventType);

          // Update users list based on event type
          if (payload.eventType === 'INSERT') {
            setUsers((prev) => {
              const next = [payload.new, ...prev];
              try { sessionStorage.setItem('cachedUsers', JSON.stringify(next)); } catch (e) { console.warn('Failed to update cached users:', e); }
              return next;
            });
          } else if (payload.eventType === 'UPDATE') {
            setUsers((prev) => {
              const next = prev.map((user) => (user.id === payload.new.id ? payload.new : user));
              try { sessionStorage.setItem('cachedUsers', JSON.stringify(next)); } catch (e) { console.warn('Failed to update cached users:', e); }
              return next;
            });
          } else if (payload.eventType === 'DELETE') {
            setUsers((prev) => {
              const next = prev.filter((user) => user.id !== payload.old.id);
              try { sessionStorage.setItem('cachedUsers', JSON.stringify(next)); } catch (e) { console.warn('Failed to update cached users:', e); }
              return next;
            });
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('✅ Real-time subscription active for UserManagement');
        } else if (status === 'CHANNEL_ERROR') {
          console.error('❌ Real-time subscription error for UserManagement');
        }
      });

    return () => {
      console.log('Cleaning up real-time subscription for UserManagement');
      subscription.unsubscribe();
    };
  }, []);

  // Check if current user is super admin
  const isSuperAdmin = currentUser?.role === 'super_admin';
  // Check if current user is admin or super admin
  const isAdminOrHigher = currentUser?.role === 'admin' || isSuperAdmin;

  const handleUpdateRole = async (userId, newRole) => {
    try {
      setActionLoading(`role-${userId}`);
      setError('');
      const updatedUser = await userService.updateRole(userId, newRole);
      
      // Update local state optimistically
      setUsers(prev => prev.map(user => 
        user.id === userId ? { ...user, role: newRole } : user
      ));

      await auditService.create({
        action: 'UPDATE_USER_ROLE',
        target: updatedUser.username,
        metadata: { userId, newRole }
      });
    } catch (err) {
      setError('Failed to update user role: ' + err.message);
      console.error('Update role error:', err);
      // Reload users to reset any optimistic updates
      await loadUsers();
    } finally {
      setActionLoading(null);
    }
  };

  const handleToggleUserStatus = async (userId, currentStatus) => {
    try {
      setActionLoading(`status-${userId}`);
      setError('');
      const updatedUser = currentStatus ? 
        await userService.deactivate(userId) :
        await userService.activate(userId);
      
      // Update local state optimistically
      setUsers(prev => prev.map(user =>
        user.id === userId ? { ...user, active: !currentStatus } : user
      ));

      await auditService.create({
        action: currentStatus ? 'DEACTIVATE_USER' : 'ACTIVATE_USER',
        target: updatedUser.username,
        metadata: { userId }
      });
    } catch (err) {
      setError(`Failed to ${currentStatus ? 'deactivate' : 'activate'} user: ` + err.message);
      console.error('Toggle status error:', err);
      // Reload users to reset any optimistic updates
      await loadUsers();
    } finally {
      setActionLoading(null);
    }
  };

  const handleVerifyUser = async (userId) => {
    try {
      setActionLoading(`verify-${userId}`);
      setError('');
      
      console.log('Verifying user:', userId);
      
      const result = await userService.update(userId, { verified: true });
      
      console.log('Verification response:', result);
      
      // Update local state optimistically
      setUsers(prev => prev.map(user =>
        user.id === userId ? { ...user, verified: true } : user
      ));

      // Get the username for audit log
      const userToVerify = users.find(u => u.id === userId);
      
      await auditService.create({
        action: 'VERIFY_USER',
        target: userToVerify?.username || 'Unknown User',
        metadata: { userId }
      });

      alert(`User ${userToVerify?.username} has been verified and can now access the system.`);
      
    } catch (err) {
      console.error('Verify user error:', err);
      setError('Failed to verify user: ' + err.message);
      
      // Reload users to reset any optimistic updates
      await loadUsers();
    } finally {
      setActionLoading(null);
    }
  };

  // Request user deletion (Admin: marks as pending, Super Admin: deletes immediately)
  const handleRequestDeletion = async (userId) => {
    try {
      setActionLoading(`delete-${userId}`);
      setError('');

      const userToMark = users.find(u => u.id === userId);

      if (isSuperAdmin) {
        // Super Admin: Direct permanent deletion
        await userService.deleteUserCompletely(userId);
        
        // Update local state
        setUsers(prev => prev.filter(user => user.id !== userId));

        await auditService.create({
          action: 'DELETE_USER_PERMANENT',
          target: userToMark?.username,
          metadata: { userId }
        });

        alert(`User ${userToMark?.username} has been permanently deleted from the system.`);
      } else if (currentUser?.role === 'admin') {
        // Admin: Mark for deletion (pending approval)
        await userService.update(userId, { marked_for_deletion: true });
        
        // Update local state optimistically
        setUsers(prev => prev.map(user =>
          user.id === userId ? { ...user, marked_for_deletion: true } : user
        ));

        await auditService.create({
          action: 'REQUEST_USER_DELETION',
          target: userToMark?.username,
          metadata: { userId, status: 'pending_approval' }
        });

        alert(`Deletion request for ${userToMark?.username} has been submitted for Super Admin approval.`);
      }

      setDeleteModalOpen(false);
      setUserToDelete(null);
    } catch (err) {
      setError('Failed to process deletion: ' + err.message);
      console.error('Deletion error:', err);
      
      // Reload users to ensure UI is in sync
      await loadUsers();
    } finally {
      setActionLoading(null);
    }
  };

  // Super Admin: Approve deletion
  const handleApproveDeletion = async (userId) => {
    try {
      setActionLoading(`approve-delete-${userId}`);
      setError('');

      const userToDelete = users.find(u => u.id === userId);
      
      // Actually delete the user
      await userService.deleteUserCompletely(userId);
      
      // Update local state
      setUsers(prev => prev.filter(user => user.id !== userId));

      await auditService.create({
        action: 'APPROVE_USER_DELETION',
        target: userToDelete?.username,
        metadata: { userId }
      });

      alert(`Deletion of ${userToDelete?.username} has been approved and completed.`);
    } catch (err) {
      setError('Failed to approve deletion: ' + err.message);
      console.error('Approval error:', err);
      await loadUsers();
    } finally {
      setActionLoading(null);
    }
  };

  // Super Admin: Decline deletion request
  const handleDeclineDeletion = async (userId) => {
    try {
      setActionLoading(`decline-delete-${userId}`);
      setError('');

      const userToUnmark = users.find(u => u.id === userId);
      
      // Remove the deletion mark
      await userService.update(userId, { marked_for_deletion: false });
      
      // Update local state optimistically
      setUsers(prev => prev.map(user =>
        user.id === userId ? { ...user, marked_for_deletion: false } : user
      ));

      await auditService.create({
        action: 'DECLINE_USER_DELETION',
        target: userToUnmark?.username,
        metadata: { userId }
      });

      alert(`Deletion request for ${userToUnmark?.username} has been declined.`);
    } catch (err) {
      setError('Failed to decline deletion: ' + err.message);
      console.error('Decline error:', err);
      await loadUsers();
    } finally {
      setActionLoading(null);
    }
  };

  // Filter users based on verification status
  const verifiedUsers = users.filter(user => user.verified);
  const pendingUsers = users.filter(user => !user.verified);

  if (loading) {
    return <div className="flex justify-center items-center h-full">Loading users...</div>;
  }

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">User Management</h1>
        {currentUser && (
          <div className="text-sm text-gray-600">
            Logged in as: <span className="font-medium capitalize">{currentUser.role.replace('_', ' ')}</span>
          </div>
        )}
      </div>

      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
          {error}
        </div>
      )}

      {/* Tab Navigation */}
      <div className="mb-6">
        <div className="border-b border-gray-200">
          <nav className="-mb-px flex space-x-8">
            <button
              onClick={() => setActiveTab('verified')}
              className={`py-2 px-1 border-b-2 font-medium text-sm ${
                activeTab === 'verified'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              Verified Users ({verifiedUsers.length})
            </button>
            <button
              onClick={() => setActiveTab('pending')}
              className={`py-2 px-1 border-b-2 font-medium text-sm ${
                activeTab === 'pending'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              Pending Verification ({pendingUsers.length})
            </button>
          </nav>
        </div>
      </div>

      {/* Verified Users Tab */}
      {activeTab === 'verified' && (
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <table className="min-w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Username</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Email</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Role</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {verifiedUsers.map((user) => {
                return (
                  <tr key={user.id}>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        {user.username}
                        {user.marked_for_deletion && (
                          <span className="ml-2 px-2 py-1 text-xs bg-red-100 text-red-800 rounded-full">
                            Pending Deletion
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">{user.email}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {isSuperAdmin ? (
                        <select
                          value={user.role}
                          onChange={(e) => handleUpdateRole(user.id, e.target.value)}
                          className="border rounded p-1"
                          disabled={actionLoading === `role-${user.id}` || user.marked_for_deletion}
                        >
                          <option value="user">User</option>
                          <option value="admin">Admin</option>
                          <option value="super_admin">Super Admin</option>
                        </select>
                      ) : (
                        <span className="capitalize">{user.role.replace('_', ' ')}</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex space-x-2">
                        {isAdminOrHigher && (
                          <>
                            {user.active && (
                              <button
                                onClick={() => handleToggleUserStatus(user.id, user.active)}
                                disabled={actionLoading === `status-${user.id}` || user.marked_for_deletion}
                                className="bg-red-100 text-red-600 px-3 py-1 rounded text-sm font-medium hover:bg-red-200 disabled:opacity-50"
                              >
                                {actionLoading === `status-${user.id}` ? 'Loading...' : 'Deactivate'}
                              </button>
                            )}
                            {!user.active && (
                              <button
                                onClick={() => handleToggleUserStatus(user.id, user.active)}
                                disabled={actionLoading === `status-${user.id}` || user.marked_for_deletion}
                                className="bg-green-100 text-green-600 px-3 py-1 rounded text-sm font-medium hover:bg-green-200 disabled:opacity-50"
                              >
                                {actionLoading === `status-${user.id}` ? 'Loading...' : 'Reactivate'}
                              </button>
                            )}
                          </>
                        )}
                        {isSuperAdmin && (
                          <button
                            onClick={() => {
                              setUserToDelete(user);
                              setDeleteModalOpen(true);
                            }}
                            disabled={actionLoading === `delete-${user.id}` || user.marked_for_deletion}
                            className="bg-red-500 text-white p-2 rounded text-sm font-medium hover:bg-red-600 disabled:opacity-50"
                            title="Delete User"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        )}
                        {currentUser?.role === 'admin' && !isSuperAdmin && (
                          <button
                            onClick={() => {
                              setUserToDelete(user);
                              setDeleteModalOpen(true);
                            }}
                            disabled={actionLoading === `delete-${user.id}` || user.marked_for_deletion}
                            className="bg-orange-500 text-white p-2 rounded text-sm font-medium hover:bg-orange-600 disabled:opacity-50"
                            title="Request Deletion"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          
          {verifiedUsers.length === 0 && (
            <div className="text-center text-gray-500 py-8">
              No verified users found.
            </div>
          )}
        </div>
      )}

      {/* Pending Verification Tab */}
      {activeTab === 'pending' && (
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <table className="min-w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Username</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Email</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Requested</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {pendingUsers.map((user) => (
                <tr key={user.id}>
                  <td className="px-6 py-4 whitespace-nowrap">{user.username}</td>
                  <td className="px-6 py-4 whitespace-nowrap">{user.email}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                    {user.created_at ? new Date(user.created_at).toLocaleDateString() : 'Unknown'}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex space-x-2">
                      {isAdminOrHigher && (
                        <button
                          onClick={() => handleVerifyUser(user.id)}
                          disabled={actionLoading === `verify-${user.id}`}
                          className="bg-green-500 text-white px-3 py-1 rounded text-sm font-medium hover:bg-green-600 disabled:opacity-50"
                        >
                          {actionLoading === `verify-${user.id}` ? 'Verifying...' : 'Verify User'}
                        </button>
                      )}
                      {isSuperAdmin && (
                        <button
                          onClick={() => {
                            setUserToDelete(user);
                            setDeleteModalOpen(true);
                          }}
                          disabled={actionLoading === `delete-${user.id}`}
                          className="bg-red-500 text-white p-2 rounded text-sm font-medium hover:bg-red-600 disabled:opacity-50"
                          title="Delete User"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          
          {pendingUsers.length === 0 && (
            <div className="text-center text-gray-500 py-8">
              No pending user verifications.
            </div>
          )}
        </div>
      )}

      {/* Pending Deletion Requests Tab (Super Admin Only) */}
      {isSuperAdmin && users.some(u => u.marked_for_deletion) && (
        <div className="mt-6 bg-white rounded-lg shadow overflow-hidden">
          <div className="bg-red-50 px-6 py-4 border-b border-red-200">
            <h2 className="text-lg font-bold text-red-800">Pending Deletion Requests</h2>
          </div>
          <table className="min-w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Username</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Email</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Role</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Requested By</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {users.filter(u => u.marked_for_deletion).map((user) => (
                <tr key={user.id}>
                  <td className="px-6 py-4 whitespace-nowrap">{user.username}</td>
                  <td className="px-6 py-4 whitespace-nowrap">{user.email}</td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="capitalize">{user.role.replace('_', ' ')}</span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">Admin Request</td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex space-x-2">
                      <button
                        onClick={() => handleApproveDeletion(user.id)}
                        disabled={actionLoading === `approve-delete-${user.id}`}
                        className="bg-red-600 text-white px-3 py-1 rounded text-sm font-medium hover:bg-red-700 disabled:opacity-50"
                      >
                        {actionLoading === `approve-delete-${user.id}` ? 'Approving...' : 'Approve'}
                      </button>
                      <button
                        onClick={() => handleDeclineDeletion(user.id)}
                        disabled={actionLoading === `decline-delete-${user.id}`}
                        className="bg-gray-500 text-white px-3 py-1 rounded text-sm font-medium hover:bg-gray-600 disabled:opacity-50"
                      >
                        {actionLoading === `decline-delete-${user.id}` ? 'Declining...' : 'Decline'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteModalOpen && userToDelete && (
        <DeleteConfirmationModal
          isOpen={deleteModalOpen}
          onClose={() => {
            setDeleteModalOpen(false);
            setUserToDelete(null);
          }}
          onConfirm={() => handleRequestDeletion(userToDelete.id)}
          user={userToDelete}
          loading={actionLoading && actionLoading.startsWith('delete-')}
          isSuperAdmin={isSuperAdmin}
          isAdmin={currentUser?.role === 'admin'}
        />
      )}
    </div>
  );
};

export default UserManagement;