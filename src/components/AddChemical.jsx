import React, { useState, useContext } from 'react';
import { ChevronLeft, FlaskConical } from 'lucide-react';
import Autocomplete from './Autocomplete';
import { createChemical } from '../services/api';
import { DatabaseContext } from '../contexts/DatabaseContext';
import { useAuth } from '../contexts/AuthContext';

const LOCATION_OPTIONS = [
  { value: 'flammable', label: 'Flammable', color: 'red', safetyClass: 'flammable' },
  { value: 'health-hazard', label: 'Health Hazard', color: 'blue', safetyClass: 'toxic' },
  { value: 'reactive', label: 'Reactive', color: 'yellow', safetyClass: 'reactive' },
  { value: 'corrosive', label: 'Corrosive', color: 'white', safetyClass: 'corrosive' },
  { value: 'moderate-hazard', label: 'Moderate Hazard', color: 'gray', safetyClass: 'moderate-hazard' },
];

const AddChemical = ({ 
  setCurrentView, 
  userRole, 
  isModal, 
  onClose, 
  loading 
}) => {
  const { chemicals, setChemicals, addAuditLog } = useContext(DatabaseContext);
  const { user } = useAuth();
  const [formData, setFormData] = useState({
    name: '',
    batch_number: '',
    brand: '',
    physical_state: 'liquid',
    unit_value: '',
    unit_measure: 'mL',
    initial_quantity: '',
    current_quantity: '',
    low_stock_threshold: '',
    expiration_date: '',
    date_of_arrival: '',
    safety_class: 'moderate-hazard',
    location: 'moderate-hazard', // Default to a safety class
    ghs_symbols: []
  });
  const [apiLoading, setApiLoading] = useState(false);
  const [error, setError] = useState('');

  const ghsOptions = [
    { value: 'explosive', label: 'Explosive' },
    { value: 'flammable', label: 'Flammable' },
    { value: 'oxidizing', label: 'Oxidizing' },
    { value: 'corrosive', label: 'Corrosive' },
    { value: 'toxic', label: 'Toxic' },
    { value: 'harmful', label: 'Harmful' },
    { value: 'health-hazard', label: 'Health Hazard' },
    { value: 'environmental-hazard', label: 'Environmental Hazard' }
  ];

  const liquidUnits = [
    { value: 'mL', label: 'mL' },
    { value: 'L', label: 'L' },
    { value: 'μL', label: 'μL' },
    { value: 'gal', label: 'gal' }
  ];

  const solidUnits = [
    { value: 'g', label: 'g' },
    { value: 'kg', label: 'kg' },
    { value: 'mg', label: 'mg' },
    { value: 'lb', label: 'lb' },
    { value: 'oz', label: 'oz' }
  ];

  // Get unique names, brands, and locations for autocomplete
  const chemicalNames = [...new Set(chemicals.map(c => c.name))].map(name => ({ name }));
  const chemicalBrands = [...new Set(chemicals.map(c => c.brand))].map(brand => ({ brand }));
  // const chemicalLocations = [...new Set(chemicals.map(c => c.location))].map(location => ({ location }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setApiLoading(true);

    try {
      // Combine unit_value and unit_measure for the database
      const combinedUnit = formData.unit_value ? `${formData.unit_value}${formData.unit_measure}` : null;

      // Capture form data before resetting
      const chemicalData = {
        name: formData.name,
        batch_number: formData.batch_number,
        brand: formData.brand || null,
        physical_state: formData.physical_state,
        unit: combinedUnit,
        initial_quantity: parseInt(formData.initial_quantity) || 0,
        current_quantity: parseInt(formData.current_quantity) || parseInt(formData.initial_quantity) || 0,
        low_stock_threshold: parseInt(formData.low_stock_threshold) || 0,
        expiration_date: formData.expiration_date || null,
        date_of_arrival: formData.date_of_arrival || null,
        safety_class: formData.safety_class,
        location: formData.location || null,
        ghs_symbols: formData.ghs_symbols
      };

      // Create optimistic item with temporary ID
      const optimisticChemical = {
        id: `temp-${Date.now()}`,
        ...chemicalData,
        created_at: new Date().toISOString()
      };

      // Immediately add to local state (optimistic update)
      setChemicals(prev => [optimisticChemical, ...prev]);

      // Reset form immediately
      setFormData({
        name: '',
        batch_number: '',
        brand: '',
        physical_state: 'liquid',
        unit_value: '',
        unit_measure: 'mL',
        initial_quantity: '',
        current_quantity: '',
        low_stock_threshold: '',
        expiration_date: '',
        date_of_arrival: '',
        safety_class: 'moderate-hazard',
        location: 'moderate-hazard', // Default to a safety class
        ghs_symbols: []
      });

      // Close modal or navigate immediately (don't wait for API)
      if (isModal && onClose) {
        onClose();
      } else if (!isModal) {
        setCurrentView('chemicals');
      }

      // Make API call in background with captured data
      const newChemical = await createChemical(chemicalData);

      console.log('✅ Chemical created successfully:', newChemical);

      // Replace optimistic item with real item from API
      if (newChemical && newChemical.id) {
        console.log('🔄 Replacing optimistic item with real item:', newChemical);
        setChemicals(prev => {
          console.log('📊 Current chemicals before replacement:', prev.length);
          
          // Remove ONLY temp items that match this chemical (by batch_number + name)
          const withoutMatchingTemp = prev.filter(chem => {
            // Always keep non-temp items (real items from DB)
            if (!chem.id || typeof chem.id !== 'string' || !chem.id.startsWith('temp-')) {
              return true;
            }
            // Remove ONLY temp items that match the new chemical's batch_number and name
            const shouldRemove = chem.batch_number === newChemical.batch_number && chem.name === newChemical.name;
            if (shouldRemove) {
              console.log('🗑️ Removing temp item:', chem.id);
            }
            return !shouldRemove;
          });
          
          console.log('📊 After removing temp items:', withoutMatchingTemp.length);
          
          // Check if the real item already exists (from real-time subscription)
          const realItemExists = withoutMatchingTemp.some(c => c.id === newChemical.id);
          console.log('✅ Real item exists from real-time?', realItemExists);
          
          // If real item doesn't exist yet, add it from API response
          if (!realItemExists) {
            console.log('➕ Adding real item from API response');
            return [newChemical, ...withoutMatchingTemp];
          }
          
          // Real item already exists from real-time, just return the cleaned list
          console.log('✓ Real item already in list from real-time');
          return withoutMatchingTemp;
        });
      }

      // Add audit log
      if (addAuditLog) {
        addAuditLog({
          type: 'chemical',
          action: 'add',
          item_name: newChemical.name,
          user_role: userRole,
          user_name: user?.user_metadata?.name || 'System',
          details: {
            batchNumber: newChemical.batch_number,
            quantity: newChemical.initial_quantity,
            location: newChemical.location,
          }
        });
      }

      console.log('🎉 Chemical added successfully!');

    } catch (error) {
      console.error('❌ Failed to add chemical:', error);
      setError(error.message || 'Failed to add chemical. Please try again.');
      
      // Remove optimistic item on error only
      setChemicals(prev => prev.filter(chem => 
        !(chem.id && typeof chem.id === 'string' && chem.id.startsWith('temp-') && 
          chem.batch_number === formData.batch_number && chem.name === formData.name)
      ));
    } finally {
      setApiLoading(false);
    }
  };

  const handleGhsChange = (symbol) => {
    setFormData(prev => ({
      ...prev,
      ghs_symbols: prev.ghs_symbols.includes(symbol)
        ? prev.ghs_symbols.filter(s => s !== symbol)
        : [...prev.ghs_symbols, symbol]
    }));
  };

  const handleAutocompleteSelect = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handlePhysicalStateChange = (state) => {
    const defaultUnit = state === 'liquid' ? 'mL' : 'g';
    setFormData(prev => ({ 
      ...prev, 
      physical_state: state,
      unit_measure: defaultUnit,
      unit_value: ''
    }));
  };

  const handleLocationChange = (locationValue) => {
    const selectedLocation = LOCATION_OPTIONS.find(opt => opt.value === locationValue);
    setFormData(prev => ({
      ...prev,
      location: locationValue,
      safety_class: selectedLocation ? selectedLocation.safetyClass : prev.safety_class
    }));
  };

  const currentUnitOptions = formData.physical_state === 'liquid' ? liquidUnits : solidUnits;

  return (
    <div>
      {!isModal && (
        <div className="detail-header">
          <button 
            onClick={() => setCurrentView('chemicals')}
            className="back-button"
            disabled={apiLoading}
          >
            <ChevronLeft className="back-icon" />
          </button>
          <h1 className="detail-title">
            <FlaskConical className="inline mr-2" />
            Add Chemical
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
            <label className="form-label">Name</label>
            <Autocomplete
              value={formData.name}
              onChange={(value) => setFormData(prev => ({ ...prev, name: value }))}
              suggestions={chemicalNames}
              placeholder="Enter chemical name"
              onSelect={(item) => handleAutocompleteSelect('name', item.name)}
              field="name"
              disabled={apiLoading}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Batch Number</label>
            <input
              type="text"
              required
              className="form-input"
              value={formData.batch_number}
              onChange={(e) => setFormData({...formData, batch_number: e.target.value})}
              disabled={apiLoading}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Brand</label>
            <Autocomplete
              value={formData.brand}
              onChange={(value) => setFormData(prev => ({ ...prev, brand: value }))}
              suggestions={chemicalBrands}
              placeholder="Enter brand name"
              onSelect={(item) => handleAutocompleteSelect('brand', item.brand)}
              field="brand"
              disabled={apiLoading}
            />
          </div>

          {/* Physical State Radio Buttons */}
          <div className="form-group">
            <label className="form-label">Physical State</label>
            <div className="physical-state-options">
              <label className={`physical-state-option ${formData.physical_state === 'liquid' ? 'active' : ''}`}>
                <input
                  type="radio"
                  name="physical_state"
                  value="liquid"
                  checked={formData.physical_state === 'liquid'}
                  onChange={(e) => handlePhysicalStateChange(e.target.value)}
                  className="physical-state-radio"
                  disabled={apiLoading}
                />
                <span className="physical-state-label">Liquid</span>
              </label>
              <label className={`physical-state-option ${formData.physical_state === 'solid' ? 'active' : ''}`}>
                <input
                  type="radio"
                  name="physical_state"
                  value="solid"
                  checked={formData.physical_state === 'solid'}
                  onChange={(e) => handlePhysicalStateChange(e.target.value)}
                  className="physical-state-radio"
                  disabled={apiLoading}
                />
                <span className="physical-state-label">Solid</span>
              </label>
            </div>
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label className="form-label">
                {formData.physical_state === 'liquid' ? 'Volume' : 'Weight'}
              </label>
              <div className="flex space-x-2">
                <input
                  type="text"
                  className="form-input flex-1"
                  value={formData.unit_value}
                  onChange={(e) => setFormData({...formData, unit_value: e.target.value})}
                  placeholder={formData.physical_state === 'liquid' ? 'e.g., 500' : 'e.g., 100'}
                  disabled={apiLoading}
                />
                <select
                  className="form-select w-24"
                  value={formData.unit_measure}
                  onChange={(e) => setFormData({...formData, unit_measure: e.target.value})}
                  disabled={apiLoading}
                >
                  {currentUnitOptions.map(unit => (
                    <option key={unit.value} value={unit.value}>
                      {unit.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Initial Quantity</label>
              <input
                type="number"
                required
                min="1"
                className="form-input"
                value={formData.initial_quantity}
                onChange={(e) => setFormData({...formData, initial_quantity: e.target.value})}
                disabled={apiLoading}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Low Stock Threshold</label>
              <input
                type="number"
                min="0"
                max={formData.initial_quantity || undefined}
                className="form-input"
                value={formData.low_stock_threshold}
                onChange={(e) => setFormData({...formData, low_stock_threshold: e.target.value})}
                placeholder="e.g., 5"
                disabled={apiLoading}
              />
            </div>
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label className="form-label">Date of Arrival</label>
              <input
                type="date"
                required
                className="form-input"
                value={formData.date_of_arrival}
                onChange={(e) => setFormData({...formData, date_of_arrival: e.target.value})}
                disabled={apiLoading}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Expiration Date</label>
              <input
                type="date"
                required
                className="form-input"
                value={formData.expiration_date}
                onChange={(e) => setFormData({...formData, expiration_date: e.target.value})}
                disabled={apiLoading}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Safety Class</label>
            <select
              className="form-select"
              value={formData.safety_class}
              onChange={(e) => setFormData({...formData, safety_class: e.target.value})}
              disabled={apiLoading}
            >
              <option value="moderate-hazard">Moderate Hazard</option>
              <option value="toxic">Toxic</option>
              <option value="corrosive">Corrosive</option>
              <option value="reactive">Reactive</option>
              <option value="flammable">Flammable</option>
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">GHS Symbols</label>
            <div className="ghs-symbols-grid">
              {ghsOptions.map(option => (
                <label key={option.value} className="ghs-checkbox-label">
                  <input
                    type="checkbox"
                    checked={formData.ghs_symbols.includes(option.value)}
                    onChange={() => handleGhsChange(option.value)}
                    className="ghs-checkbox"
                    disabled={apiLoading}
                  />
                  <span className="ghs-checkbox-text">{option.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Location</label>
            <div className="location-radio-group">
              {LOCATION_OPTIONS.map(option => (
                <label key={option.value} className={`location-radio-label location-${option.color}`}>
                  <input
                    type="radio"
                    name="location"
                    value={option.value}
                    checked={formData.location === option.value}
                    onChange={(e) => handleLocationChange(e.target.value)}
                    disabled={apiLoading}
                  />
                  <span className="location-label-text">{option.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-center pt-4">
            <button
              type="submit"
              className="form-button"
              disabled={apiLoading || loading}
            >
              {apiLoading ? 'Adding...' : 'Add Chemical'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddChemical;