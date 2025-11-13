import React, { useState, useContext } from 'react';
import { ChevronLeft, Microscope } from 'lucide-react';
import Autocomplete from './Autocomplete';
import { createEquipment } from '../services/api';
import { DatabaseContext } from '../contexts/DatabaseContext';
import { useAuth } from '../contexts/AuthContext';

const AddEquipment = ({ 
  setCurrentView, 
  userRole, 
  isModal, 
  onClose 
}) => {
  const { equipment, setEquipment, addAuditLog } = useContext(DatabaseContext);
  const { user } = useAuth();
  const [formData, setFormData] = useState({
    name: '',
    model: '',
    serial_id: '',
    status: 'Available',
    location: '',
    purchase_date: '',
    warranty_expiration: '',
    equipment_condition: 'Good'
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Get unique data for autocomplete
  const equipmentNames = [...new Set(equipment.map(e => e.name))].map(name => ({ name }));
  const equipmentModels = [...new Set(equipment.map(e => e.model))].map(model => ({ model }));
  const equipmentLocations = [...new Set(equipment.map(e => e.location))].map(location => ({ location }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // Create optimistic item with temporary ID
      const optimisticEquipment = {
        id: `temp-${Date.now()}`,
        name: formData.name,
        model: formData.model || null,
        serial_id: formData.serial_id,
        status: formData.status,
        location: formData.location || null,
        purchase_date: formData.purchase_date || null,
        warranty_expiration: formData.warranty_expiration || null,
        equipment_condition: formData.equipment_condition,
        created_at: new Date().toISOString()
      };

      // Immediately add to local state (optimistic update)
      setEquipment(prev => [optimisticEquipment, ...prev]);

      // Reset form immediately
      setFormData({
        name: '',
        model: '',
        serial_id: '',
        status: 'Available',
        location: '',
        purchase_date: '',
        warranty_expiration: '',
        equipment_condition: 'Good'
      });

      // Close modal or navigate immediately (don't wait for API)
      if (isModal && onClose) {
        onClose();
      } else if (!isModal) {
        setCurrentView('equipment');
      }

      // Make API call in background
      const newEquipment = await createEquipment({
        name: formData.name,
        model: formData.model || null,
        serial_id: formData.serial_id,
        status: formData.status,
        location: formData.location || null,
        purchase_date: formData.purchase_date || null,
        warranty_expiration: formData.warranty_expiration || null,
        equipment_condition: formData.equipment_condition
      });

      console.log('✅ Equipment created successfully:', newEquipment);

      // Replace optimistic item with real item from API
      if (newEquipment && newEquipment.id) {
        setEquipment(prev => {
          // Try exact optimistic id replacement first
          let replaced = false;
          const mapped = prev.map(eq => {
            if (eq.id === optimisticEquipment.id) {
              replaced = true;
              return newEquipment;
            }

            // Fallback: match by serial_id + name for cases where the
            // real record was inserted (via realtime) before the API response
            if (!replaced && typeof eq.id === 'string' && eq.id.startsWith('temp-') &&
                eq.serial_id === newEquipment.serial_id && eq.name === newEquipment.name) {
              replaced = true;
              return newEquipment;
            }

            return eq;
          });

          // If nothing was replaced, ensure we don't duplicate the new item
          if (!replaced) {
            const exists = prev.some(e => e.id === newEquipment.id || (e.serial_id === newEquipment.serial_id && e.name === newEquipment.name));
            if (!exists) {
              return [newEquipment, ...prev];
            }
          }

          return mapped;
        });
      }

      // Add audit log
      if (addAuditLog) {
        addAuditLog({
          type: 'equipment',
          action: 'add',
          item_name: newEquipment.name,
          user_role: userRole,
          user_name: user?.user_metadata?.name || 'System',
          details: {
            model: newEquipment.model,
            serial_id: newEquipment.serial_id,
            status: newEquipment.status,
            condition: newEquipment.equipment_condition
          }
        });
      }

      console.log('🎉 Equipment added successfully!');

    } catch (error) {
      console.error('❌ Failed to add equipment:', error);
      setError(error.message || 'Failed to add equipment. Please try again.');
      
      // Remove optimistic item on error
      setEquipment(prev => prev.filter(eq => !eq.id.startsWith('temp-')));
    } finally {
      setLoading(false);
    }
  };

  const handleAutocompleteSelect = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  return (
    <div>
      {!isModal && (
        <div className="detail-header">
          <button 
            onClick={() => setCurrentView('equipment')}
            className="back-button"
            disabled={loading}
          >
            <ChevronLeft className="back-icon" />
          </button>
          <h1 className="detail-title">
            <Microscope className="inline mr-2" />
            Add Equipment
          </h1>
        </div>
      )}

      <div className="form-container">
        {error && (
          <div className="error-message mb-4">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="form-group">
            <label className="form-label">Equipment Name</label>
            <Autocomplete
              value={formData.name}
              onChange={(value) => setFormData(prev => ({ ...prev, name: value }))}
              suggestions={equipmentNames}
              placeholder="Enter equipment name"
              onSelect={(item) => handleAutocompleteSelect('name', item.name)}
              field="name"
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Model Number</label>
            <Autocomplete
              value={formData.model}
              onChange={(value) => setFormData(prev => ({ ...prev, model: value }))}
              suggestions={equipmentModels}
              placeholder="Enter model number"
              onSelect={(item) => handleAutocompleteSelect('model', item.model)}
              field="model"
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Serial Number</label>
            <input
              type="text"
              required
              className="form-input"
              value={formData.serial_id}
              onChange={(e) => setFormData({...formData, serial_id: e.target.value})}
              disabled={loading}
            />
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label className="form-label">Status</label>
              <select
                className="form-select"
                value={formData.status}
                onChange={(e) => setFormData({...formData, status: e.target.value})}
                disabled={loading}
              >
                <option value="Available">Available</option>
                <option value="Broken">Broken</option>
                <option value="Under Maintenance">Under Maintenance</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Condition</label>
              <select
                className="form-select"
                value={formData.equipment_condition}
                onChange={(e) => setFormData({...formData, equipment_condition: e.target.value})}
                disabled={loading}
              >
                <option value="Good">Good</option>
                <option value="Needs Repair">Needs Repair</option>
                <option value="Broken">Broken</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Location</label>
            <Autocomplete
              value={formData.location}
              onChange={(value) => setFormData(prev => ({ ...prev, location: value }))}
              suggestions={equipmentLocations}
              placeholder="Enter location"
              onSelect={(item) => handleAutocompleteSelect('location', item.location)}
              field="location"
              disabled={loading}
            />
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label className="form-label">Purchase Date</label>
              <input
                type="date"
                className="form-input"
                value={formData.purchase_date}
                onChange={(e) => setFormData({...formData, purchase_date: e.target.value})}
                disabled={loading}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Warranty Expiration</label>
              <input
                type="date"
                className="form-input"
                value={formData.warranty_expiration}
                onChange={(e) => setFormData({...formData, warranty_expiration: e.target.value})}
                disabled={loading}
              />
            </div>
          </div>

          <div className="flex justify-center pt-4">
            <button
              type="submit"
              className="form-button"
              disabled={loading}
            >
              {loading ? 'Adding...' : 'Add Equipment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddEquipment;