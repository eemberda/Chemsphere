// src/components/DetailView.jsx
import React, { useState, useEffect, useContext } from 'react';
import { ChevronLeft, Edit, Trash2, User, MapPin, Clock, Microscope, StickyNote } from 'lucide-react';
import { safetyColors, statusColors, ghsSymbols } from '../utils/data';
import { formatDate, normalizeGhsSymbols } from '../utils/helpers';
import { 
  updateChemical as apiUpdateChemical, 
  deleteChemical as apiDeleteChemical, 
  updateEquipment as apiUpdateEquipment, 
  deleteEquipment as apiDeleteEquipment,
} from '../services/api';
import { getChemicalUsageLogs } from '../services/usageLogService';
import { DatabaseContext } from '../contexts/DatabaseContext';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase/supabaseClient';

// Helper function to get user display name
const getUserDisplayName = (user) => {
  if (!user) return 'System';
  
  const userName = user.user_metadata?.name || 
                  user.user_metadata?.full_name || 
                  user.user_metadata?.username;
  
  if (userName) return userName;
  
  if (user.email) {
    const emailUsername = user.email.split('@')[0];
    const formattedUsername = emailUsername
      .split(/[._]/)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
    
    return formattedUsername;
  }
  
  return 'System';
};

// Helper function to safely normalize GHS symbols
const safeNormalizeGhsSymbols = (symbols) => {
  if (!symbols) return [];
  
  try {
    if (Array.isArray(symbols)) return symbols;
    
    if (typeof symbols === 'string') {
      try {
        const parsed = JSON.parse(symbols);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        return [symbols];
      }
    }
    
    return [];
  } catch (error) {
    console.error('Error normalizing GHS symbols:', error);
    return [];
  }
};

const DetailView = ({ 
  selectedItem, 
  setCurrentView, 
  userRole, 
  chemicals, 
  equipment
}) => {
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [usageLogs, setUsageLogs] = useState([]);
  
  const { addAuditLog, setChemicals, setEquipment } = useContext(DatabaseContext);
  const { user } = useAuth();
  
  const isAdmin = userRole === 'admin';
  const isChemical = selectedItem?.type === 'chemical';

  // Helper functions
  const formatDateForInput = (dateString) => {
    if (!dateString) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return dateString;
    
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';
    
    return date.toISOString().split('T')[0];
  };

  const initializeEditForm = (item) => {
    if (!item) return null;
    
    const cleanItem = { ...item };
    const dateFields = ['expiration_date', 'date_of_arrival', 'purchase_date', 'warranty_expiration'];
    
    dateFields.forEach(field => {
      if (cleanItem[field]) {
        cleanItem[field] = formatDateForInput(cleanItem[field]);
      }
    });
    
    return cleanItem;
  };

  const cleanFormData = (data) => {
    const excludedFields = ['usage_log', 'type', 'maintenance_log', 'assigned_user_name', 'assignedUserId'];
    
    return Object.fromEntries(
      Object.entries(data)
        .filter(([key]) => !excludedFields.includes(key))
        .map(([key, value]) => [key, value === undefined || value === '' ? null : value])
    );
  };

  // Fetch usage logs for chemical
  const fetchChemicalUsageLogs = async (chemicalId) => {
    try {
      console.log('🔍 Fetching usage logs for chemical:', chemicalId);
      
      const { data: chemicalUsages, error: usageError } = await supabase
        .from('chemical_usage')
        .select('*')
        .eq('chemical_id', chemicalId);

      if (usageError) throw usageError;

      const logsWithDetails = await Promise.all(
        (chemicalUsages || []).map(async (usage) => {
          const { data: usageLog } = await supabase
            .from('usage_logs')
            .select('*')
            .eq('id', usage.usage_log_id)
            .single();

          return {
            ...usage,
            ...usageLog,
            quantity: usage.quantity,
            unit: usage.unit,
            opened: usage.opened,
            remaining_amount: usage.remaining_amount
          };
        })
      );

      console.log('✅ Chemical usage logs fetched:', logsWithDetails);
      return logsWithDetails || [];
    } catch (error) {
      console.error('Failed to fetch chemical usage logs:', error);
      return [];
    }
  };

  // Fetch equipment usage logs
  const fetchEquipmentUsageLogs = async (equipmentId) => {
    try {
      console.log('🔍 Fetching usage logs for equipment:', equipmentId);
      
      const { data: equipmentLinks, error: linkError } = await supabase
        .from('usage_log_equipment')
        .select('*')
        .eq('equipment_id', equipmentId);

      if (linkError) throw linkError;

      const logsWithDetails = await Promise.all(
        (equipmentLinks || []).map(async (link) => {
          const { data: usageLog } = await supabase
            .from('usage_logs')
            .select('*')
            .eq('id', link.usage_log_id)
            .single();

          if (!usageLog) return null;

          const { data: chemicalUsages } = await supabase
            .from('chemical_usage')
            .select('chemical_id, quantity, unit')
            .eq('usage_log_id', link.usage_log_id);

          const chemicalsWithDetails = await Promise.all(
            (chemicalUsages || []).map(async (usage) => {
              const { data: chemical } = await supabase
                .from('chemicals')
                .select('name')
                .eq('id', usage.chemical_id)
                .single();

              return {
                ...usage,
                chemical_name: chemical?.name || 'Unknown Chemical'
              };
            })
          );

          return {
            ...usageLog,
            equipment_usage_id: link.id,
            chemicals_used: chemicalsWithDetails
          };
        })
      );

      const validLogs = logsWithDetails.filter(log => log !== null)
        .sort((a, b) => new Date(b.date) - new Date(a.date));

      console.log('✅ Equipment usage logs fetched:', validLogs);
      return validLogs;
    } catch (error) {
      console.error('Failed to fetch equipment usage logs:', error);
      return [];
    }
  };

  // Effects - Initialize form and fetch usage logs
  useEffect(() => {
    if (selectedItem) {
      setEditForm(initializeEditForm(selectedItem));
      
      const loadUsageLogs = async () => {
        let logs = [];
        if (isChemical) {
          logs = await fetchChemicalUsageLogs(selectedItem.id);
        } else {
          logs = await fetchEquipmentUsageLogs(selectedItem.id);
        }
        setUsageLogs(logs);
      };
      loadUsageLogs();
    }
  }, [selectedItem]);

  // Set up real-time subscription for the specific item
  useEffect(() => {
    if (!selectedItem) return;

    console.log(`Setting up real-time subscription for DetailView (${selectedItem.type})...`);
    
    const tableName = isChemical ? 'chemicals' : 'equipment';
    
    const subscription = supabase
      .channel(`detail-view-${selectedItem.type}-${selectedItem.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: tableName,
          filter: `id=eq.${selectedItem.id}`
        },
        (payload) => {
          console.log(`${selectedItem.type} details updated:`, payload);
          
          // Update the edit form with new data
          setEditForm(initializeEditForm(payload.new));
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: tableName,
          filter: `id=eq.${selectedItem.id}`
        },
        (payload) => {
          console.log(`${selectedItem.type} deleted:`, payload);
          // Navigate back to list when item is deleted
          setCurrentView(isChemical ? 'chemicals' : 'equipment');
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log(`✅ Real-time active for DetailView (${selectedItem.type})`);
        } else if (status === 'CHANNEL_ERROR') {
          console.error(`❌ Real-time subscription error for DetailView`);
        }
      });

    return () => {
      console.log(`Cleaning up real-time subscription for DetailView`);
      subscription.unsubscribe();
    };
  }, [selectedItem, isChemical]);

  // Set up real-time subscription for usage logs
  useEffect(() => {
    if (!selectedItem) return;

    console.log(`Setting up usage logs real-time subscription...`);
    
    // For chemicals, watch chemical_usage table
    // For equipment, watch usage_log_equipment table
    const logTable = isChemical ? 'chemical_usage' : 'usage_log_equipment';
    const filterColumn = isChemical ? 'chemical_id' : 'equipment_id';
    
    const subscription = supabase
      .channel(`usage-logs-${selectedItem.type}-${selectedItem.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: logTable,
          filter: `${filterColumn}=eq.${selectedItem.id}`
        },
        async (payload) => {
          console.log(`Usage log changed for ${selectedItem.type}:`, payload.eventType);
          
          // Refetch usage logs when they change
          let logs = [];
          if (isChemical) {
            logs = await fetchChemicalUsageLogs(selectedItem.id);
          } else {
            logs = await fetchEquipmentUsageLogs(selectedItem.id);
          }
          setUsageLogs(logs);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log(`✅ Real-time active for usage logs`);
        }
      });

    return () => {
      subscription.unsubscribe();
    };
  }, [selectedItem, isChemical]);

  // Event handlers
  const handleInputChange = (e) => {
    const { name, value, type } = e.target;
    
    let processedValue = value;
    if (type === 'number') {
      processedValue = value === '' ? null : Number(value);
    } else if (type === 'date') {
      processedValue = value || null;
    }
    
    setEditForm(prev => ({
      ...prev,
      [name]: processedValue
    }));
  };

  const handlePhysicalStateChange = (state) => {
    setEditForm(prev => ({ 
      ...prev, 
      physical_state: state,
      unit: ''
    }));
  };

  const handleSave = async () => {
    if (!editForm) return;
    
    try {
      setLoading(true);
      setError('');
      
      const cleanData = cleanFormData(editForm);
      console.log('🔍 Sending update data:', cleanData);
      
      let updatedItem;
      let auditData;

      if (isChemical) {
        console.log('🧪 Updating chemical...');
        
        // Optimistically update UI
        if (setChemicals) {
          setChemicals(prev => prev.map(chem => 
            chem.id === selectedItem.id ? { ...chem, ...cleanData } : chem
          ));
        }
        
        // Exit edit mode immediately
        setEditing(false);
        
        // Update in background
        updatedItem = await apiUpdateChemical(selectedItem.id, cleanData);
        console.log('✅ Chemical update response:', updatedItem);
        
        if (!updatedItem?.id) {
          throw new Error('Failed to update chemical: Invalid response from server');
        }
        
        auditData = {
          type: 'chemical',
          action: 'update',
          itemName: updatedItem.name,
          user_role: userRole,  
          user_name: getUserDisplayName(user) || 'System',            
          details: { batchNumber: updatedItem.batch_number }
        };
      } else {
        console.log('🔧 Updating equipment...');
        
        // Optimistically update UI
        if (setEquipment) {
          setEquipment(prev => prev.map(eq => 
            eq.id === selectedItem.id ? { ...eq, ...cleanData } : eq
          ));
        }
        
        // Exit edit mode immediately
        setEditing(false);
        
        // Update in background
        updatedItem = await apiUpdateEquipment(selectedItem.id, cleanData);
        console.log('✅ Equipment update response:', updatedItem);
        
        if (!updatedItem) {
          throw new Error('Failed to update equipment: Empty response from server');
        }
        
        auditData = {
          type: 'equipment',
          action: 'update',
          itemName: updatedItem.name || selectedItem.name,
          user_role: userRole,  
          user_name: getUserDisplayName(user) || 'System',            
          details: { 
            model: updatedItem.model,
            serial_id: updatedItem.serial_id,
            status: updatedItem.status,
            condition: updatedItem.equipment_condition
          }        
        };
      }

      // Add audit log
      if (addAuditLog && auditData) {
        addAuditLog(auditData);
      }

      console.log('🎉 Update successful!');
    } catch (error) {
      console.error('❌ Failed to update:', error);
      handleError(error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Are you sure you want to delete this ${selectedItem.type}?`)) {
      return;
    }
    
    try {
      setLoading(true);
      setError('');
      
      let auditData;

      if (isChemical) {
        // Optimistically remove from UI
        if (setChemicals) {
          setChemicals(prev => prev.filter(chem => chem.id !== selectedItem.id));
        }
        
        // Navigate back immediately
        setCurrentView('chemicals');
        
        // Delete in background
        await apiDeleteChemical(selectedItem.id);
        
        auditData = {
          type: 'chemical',
          action: 'delete',
          item_name: selectedItem.name,
          user_role: userRole,         
          user_name: getUserDisplayName(user) || 'System', 
          details: { batchNumber: selectedItem.batch_number }
        };
      } else {
        // Optimistically remove from UI
        if (setEquipment) {
          setEquipment(prev => prev.filter(eq => eq.id !== selectedItem.id));
        }
        
        // Navigate back immediately
        setCurrentView('equipment');
        
        // Delete in background
        await apiDeleteEquipment(selectedItem.id);
        
        auditData = {
          type: 'equipment',
          action: 'delete',
          item_name: selectedItem.name,
          user_role: userRole,         
          user_name: getUserDisplayName(user) || 'System', 
          details: { serialId: selectedItem.serial_id }
        };
      }

      // Add audit log
      if (addAuditLog && auditData) {
        addAuditLog(auditData);
      }

      console.log('✅ Item deleted successfully');

    } catch (error) {
      console.error('Failed to delete:', error);
      setError('Failed to delete item. Please try again.');
      
      // If deletion fails, real-time subscription will restore correct state
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    setEditForm(initializeEditForm(selectedItem));
    setEditing(false);
    setError('');
  };

  const handleError = (error) => {
    if (error.response) {
      setError(`Server error: ${error.response.status} - ${error.response.data?.message || 'Unknown error'}`);
    } else if (error.request) {
      setError('Network error: Could not connect to server');
    } else {
      setError(error.message || 'Failed to update item. Please try again.');
    }
  };

  // Render components
  const renderHeader = () => (
    <div className="detail-header">
      <button 
        onClick={() => setCurrentView(isChemical ? 'chemicals' : 'equipment')}
        className="back-button"
        disabled={loading}
      >
        <ChevronLeft className="back-icon" />
      </button>
      <h1 className="detail-title">
        {isChemical ? 'Chemical' : 'Equipment'} Details
      </h1>
      {isAdmin && renderActionButtons()}
    </div>
  );

  const renderActionButtons = () => (
    <div className="ml-auto flex gap-2">
      {editing ? (
        <>
          <button onClick={handleCancel} className="form-button bg-gray-500" disabled={loading}>
            Cancel
          </button>
          <button onClick={handleSave} className="form-button" disabled={loading}>
            {loading ? 'Saving...' : 'Save'}
          </button>
        </>
      ) : (
        <>
          <button onClick={() => setEditing(true)} className="view-button" disabled={loading}>
            <Edit className="view-icon" />
          </button>
          <button onClick={handleDelete} className="view-button text-red-500" disabled={loading}>
            <Trash2 className="view-icon" />
          </button>
        </>
      )}
    </div>
  );

  const renderError = () => (
    error && (
      <div className="error-message mb-4">
        {error}
      </div>
    )
  );

  const renderChemicalProperties = () => {
    const chemical = editing ? editForm : selectedItem;
    
    const properties = [
      { label: 'Batch Number', name: 'batch_number', type: 'text' },
      { label: 'Brand', name: 'brand', type: 'text' },
      { label: 'Initial Quantity', name: 'initial_quantity', type: 'number' },
      { label: 'Current Quantity', name: 'current_quantity', type: 'number' },
      { label: 'Expiration Date', name: 'expiration_date', type: 'date' },
      { label: 'Date of Arrival', name: 'date_of_arrival', type: 'date' },
      { label: 'Location', name: 'location', type: 'text' },
    ];

    return (
      <div className="detail-properties">
        {properties.map(({ label, name, type }) => (
          <div key={name} className="detail-property">
            <span className="property-label">{label}:</span>
            {editing ? (
              <input
                type={type}
                name={name}
                value={chemical[name] || ''}
                onChange={handleInputChange}
                className="form-input"
                disabled={loading}
              />
            ) : (
              <span className="property-value">{chemical[name] || 'N/A'}</span>
            )}
          </div>
        ))}
        
        {/* Physical State */}
        <div className="detail-property">
          <span className="property-label">Physical State:</span>
          {editing ? (
            <div className="flex space-x-4 mt-2">
              {['liquid', 'solid'].map(state => (
                <label key={state} className="flex items-center">
                  <input
                    type="radio"
                    name="physical_state"
                    value={state}
                    checked={chemical.physical_state === state}
                    onChange={(e) => handlePhysicalStateChange(e.target.value)}
                    className="mr-2"
                    disabled={loading}
                  />
                  <span className="capitalize">{state}</span>
                </label>
              ))}
            </div>
          ) : (
            <span className="property-value capitalize">{chemical.physical_state}</span>
          )}
        </div>
        
        {/* Unit */}
        <div className="detail-property">
          <span className="property-label">
            {chemical.physical_state === 'liquid' ? 'Volume' : 'Weight'}:
          </span>
          {editing ? (
            <input
              type="text"
              name="unit"
              value={chemical.unit || ''}
              onChange={handleInputChange}
              className="form-input"
              placeholder={chemical.physical_state === 'liquid' ? 'e.g., 500mL, 1L' : 'e.g., 100g, 1kg'}
              disabled={loading}
            />
          ) : (
            <span className="property-value">{chemical.unit || 'N/A'}</span>
          )}
        </div>
        
        {/* Safety Class */}
        <div className="detail-property">
          <span className="property-label">Safety Class:</span>
          {editing ? (
            <select
              name="safety_class"
              value={chemical.safety_class || ''}
              onChange={handleInputChange}
              className="form-select"
              disabled={loading}
            >
              <option value="moderate-hazard">Moderate Hazard</option>
              <option value="toxic">Toxic</option>
              <option value="corrosive">Corrosive</option>
              <option value="reactive">Reactive</option>
              <option value="flammable">Flammable</option>
            </select>
          ) : (
            <span className={`status-badge ${safetyColors[chemical.safety_class]}`}>
              {chemical.safety_class}
            </span>
          )}
        </div>
        
        {/* GHS Symbols */}
        {!editing && chemical.ghs_symbols && (
          <div className="detail-property">
            <span className="property-label">GHS Symbols:</span>
            <div className="ghs-symbols">
              {safeNormalizeGhsSymbols(chemical.ghs_symbols).map(symbol => {
                const imgSrc = ghsSymbols[symbol];
                if (!imgSrc) {
                  return (
                    <span key={symbol} className="ghs-symbol-missing" title={symbol}>
                      {symbol}
                    </span>
                  );
                }
                
                return (
                  <img
                    key={symbol}
                    src={imgSrc}
                    alt={symbol}
                    title={symbol}
                    className="ghs-symbol-image"
                    onError={(e) => {
                      e.target.style.display = 'none';
                      console.error(`Failed to load GHS symbol: ${symbol}`);
                    }}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderEquipmentProperties = () => {
    const equipmentItem = editing ? editForm : selectedItem;
    
    const properties = [
      { label: 'Model Number', name: 'model', type: 'text' },
      { label: 'Serial ID', name: 'serial_id', type: 'text' },
      { label: 'Location', name: 'location', type: 'text' },
      { label: 'Purchase Date', name: 'purchase_date', type: 'date' },
      { label: 'Warranty Expiration', name: 'warranty_expiration', type: 'date' },
      { label: 'Last Maintenance', name: 'last_maintenance', type: 'text', readOnly: true },
      { label: 'Next Maintenance', name: 'next_maintenance', type: 'text', readOnly: true },
    ];

    return (
      <div className="detail-properties">
        {properties.map(({ label, name, type, readOnly }) => (
          <div key={name} className="detail-property">
            <span className="property-label">{label}:</span>
            {editing && !readOnly ? (
              <input
                type={type}
                name={name}
                value={equipmentItem[name] || ''}
                onChange={handleInputChange}
                className="form-input"
                disabled={loading}
              />
            ) : (
              <span className="property-value">
                {type === 'date' ? formatDate(equipmentItem[name]) : equipmentItem[name] || 'N/A'}
              </span>
            )}
          </div>
        ))}
        
        {/* Status */}
        <div className="detail-property">
          <span className="property-label">Status:</span>
          {editing ? (
            <select
              name="status"
              value={equipmentItem.status || ''}
              onChange={handleInputChange}
              className="form-select"
              disabled={loading}
            >
              <option value="Available">Available</option>
              <option value="Broken">Broken</option>
              <option value="Under Maintenance">Under Maintenance</option>
            </select>
          ) : (
            <span className={`status-badge ${statusColors[equipmentItem.status]}`}>
              {equipmentItem.status}
            </span>
          )}
        </div>
        
        {/* Condition */}
        <div className="detail-property">
          <span className="property-label">Condition:</span>
          {editing ? (
            <select
              name="equipment_condition"
              value={equipmentItem.equipment_condition || ''}
              onChange={handleInputChange}
              className="form-select"
              disabled={loading}
            >
              <option value="Good">Good</option>
              <option value="Needs Repair">Needs Repair</option>
              <option value="Broken">Broken</option>
            </select>
          ) : (
            <span className="property-value">{equipmentItem.equipment_condition}</span>
          )}
        </div>
      </div>
    );
  };

  const renderUsageLog = () => {
    const title = isChemical ? 'Usage Log' : 'Usage History';
    const emptyMessage = isChemical ? 'No usage recorded' : 'No usage recorded';

    return (
      <div>
        <h3 className="detail-section-title">{title}</h3>
        <div className="log-container">
          {usageLogs?.map((log, index) => (
            <div key={index} className="log-item">
              <div className="log-header">
                <div>
                  <p className="log-user">
                    <User size={15} className="inline mr-1" />
                    {log.user_name || 'Unknown User'}
                  </p>
                  <p className="log-location">
                    <MapPin size={15} className="inline mr-1" />
                    {log.location || 'N/A'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="log-date">
                    <Clock size={15} className="inline mr-1" />
                    {formatDate(log.date)}
                  </p>
                </div>
              </div>
              
              {/* Chemical-specific details */}
              {isChemical && (
                <>
                  <div className="log-details">
                    <span className="log-quantity">
                      Quantity: {log.quantity} ({log.unit || 'units'} each)
                    </span>
                    {log.opened && <span className="log-tag">Opened</span>}
                    {log.remaining_amount && (
                      <span className="log-tag">{log.remaining_amount} remaining</span>
                    )}
                  </div>
                </>
              )}
              
              {/* Equipment-specific details */}
              {!isChemical && log.chemicals_used && log.chemicals_used.length > 0 && (
                <div className="log-details">
                  <p className="text-sm font-medium text-gray-700 mb-1">Chemicals used:</p>
                  <div className="flex flex-wrap gap-1">
                    {log.chemicals_used.map((chemical, chemIndex) => (
                      <span key={chemIndex} className="chemical-tag">
                        {chemical.chemical_name} ({chemical.quantity} {chemical.unit})
                      </span>
                    ))}
                  </div>
                </div>
              )}
              
              {/* Notes */}
              {log.notes && (
                <p className="text-xs text-gray-500 mt-2">
                  <StickyNote size={15} className="inline mr-1" />
                  {log.notes}
                </p>
              )}
            </div>
          ))}
          {(!usageLogs || usageLogs.length === 0) && (
            <p className="no-data">{emptyMessage}</p>
          )}
        </div>
      </div>
    );
  };

  // Main render
  if (!selectedItem || !editForm) return null;

  return (
    <div>
      {renderHeader()}
      {renderError()}
      
      <div className="detail-container">
        <div className="detail-grid">
          <div>
            <h2 className="detail-section-title">{editForm.name}</h2>
            {isChemical ? renderChemicalProperties() : renderEquipmentProperties()}
          </div>
          
          <div>
            {renderUsageLog()}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DetailView;