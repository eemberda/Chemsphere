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
    status: '',
    location: '',
    purchase_date: '',
    warranty_expiration: ''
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
      // Build DB-ready payload (snake_case, only valid columns)
      // Basic validation for required fields
      if (!formData.status) {
        throw new Error('Please choose a status.');
      }
      if (!formData.location) {
        throw new Error('Please enter a location.');
      }

      const equipmentData = {
        name: formData.name,
        model: formData.model || 'N/A',
        serial_id: formData.serial_id,
        status: formData.status,
        location: formData.location,
        purchase_date: formData.purchase_date || new Date().toISOString().split('T')[0],
        warranty_expiration: formData.warranty_expiration || new Date().toISOString().split('T')[0]
      };

      // Make API call FIRST (wait for it)
      console.log('🔄 Sending equipment to database:', equipmentData);
      
      // Add timeout to catch hanging requests
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Database insert timeout - please check your connection')), 10000)
      );
      
      const newEquipment = await Promise.race([
        createEquipment(equipmentData),
        timeoutPromise
      ]);
      
      console.log('✅ Equipment created successfully:', newEquipment);

      // Immediately add to state (don't wait for realtime)
      console.log('➕ Adding equipment to state immediately');
      setEquipment(prev => {
        console.log('Current equipment count:', prev.length);
        const exists = prev.some(eq => eq.id === newEquipment.id);
        if (exists) {
          console.log('⚠️ Equipment already exists, not adding');
          return prev;
        }
        const newState = [newEquipment, ...prev];
        console.log('✅ New equipment count:', newState.length);
        return newState;
      });

      // Reset form immediately
      setFormData({
        name: '',
        model: '',
        serial_id: '',
        status: '',
        location: '',
        purchase_date: '',
        warranty_expiration: ''
      });

      // Close modal or navigate immediately
      if (isModal && onClose) {
        onClose();
      } else if (!isModal) {
        setCurrentView('equipment');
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
                <option value="">Choose Status</option>
                <option value="Available">Available</option>
                <option value="Broken">Broken</option>
                <option value="Under Maintenance">Under Maintenance</option>
              </select>
            </div>
            {/* Condition removed: rely on Status only */}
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