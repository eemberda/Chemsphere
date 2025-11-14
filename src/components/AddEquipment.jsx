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
      // Capture form data before resetting
      const equipmentData = {
        name: formData.name,
        model: formData.model || null,
        serial_id: formData.serial_id,
        status: formData.status,
        location: formData.location || null,
        purchase_date: formData.purchase_date || null,
        warranty_expiration: formData.warranty_expiration || null,
        equipment_condition: formData.equipment_condition
      };

      // Create optimistic item with temporary ID
      const optimisticEquipment = {
        id: `temp-${Date.now()}`,
        ...equipmentData,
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

      // Make API call in background with captured data
      const newEquipment = await createEquipment(equipmentData);

      console.log('✅ Equipment created successfully:', newEquipment);

      // Replace optimistic item with real item from API
      if (newEquipment && newEquipment.id) {
        console.log('🔄 Replacing optimistic equipment with real item:', newEquipment);
        setEquipment(prev => {
          console.log('📊 Current equipment before replacement:', prev.length);
          
          // Remove any temp items with matching serial_id and name
          const withoutTemp = prev.filter(eq => {
            if (!eq.id || typeof eq.id !== 'string' || !eq.id.startsWith('temp-')) {
              return true;
            }
            const shouldRemove = eq.serial_id === newEquipment.serial_id && eq.name === newEquipment.name;
            if (shouldRemove) {
              console.log('🗑️ Removing temp equipment:', eq.id);
            }
            return !shouldRemove;
          });
          
          console.log('📊 After removing temp equipment:', withoutTemp.length);
          
          // Check if real item already exists (from real-time subscription)
          const exists = withoutTemp.some(e => e.id === newEquipment.id);
          console.log('✅ Real equipment exists from real-time?', exists);
          
          if (!exists) {
            console.log('➕ Adding real equipment from API response');
            return [newEquipment, ...withoutTemp];
          }
          
          console.log('✓ Real equipment already in list from real-time');
          return withoutTemp;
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
            serialId: newEquipment.serial_id,
            model: newEquipment.model,
            status: newEquipment.status,
          }
        });
      }

      console.log('🎉 Equipment added successfully!');

    } catch (error) {
      console.error('❌ Failed to add equipment:', error);
      setError(error.message || 'Failed to add equipment. Please try again.');
      
      // Remove only the specific failed optimistic item
      setEquipment(prev => prev.filter(eq => {
        if (!eq.id || typeof eq.id !== 'string' || !eq.id.startsWith('temp-')) {
          return true;
        }
        return !(eq.serial_id === formData.serial_id && eq.name === formData.name);
      }));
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