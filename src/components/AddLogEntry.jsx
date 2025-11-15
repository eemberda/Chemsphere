// src/components/AddLogEntry.jsx
import React, { useState, useEffect, useCallback, useContext } from 'react';
import { Save, X, User, Calendar, FlaskConical, Microscope, MapPin } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { logChemicalUsage } from '../services/usageLogService';
import { DatabaseContext } from '../contexts/DatabaseContext';
import { createChemical, updateChemicalQuantity } from '../services/chemicalService'; 

// Constants
const CHEMICAL_TYPES = [
  { value: 'inventory', label: 'New Containers' },
  { value: 'open', label: 'Opened Containers' },
  { value: 'expired', label: 'Expired' }
];

// Helper functions
const getUserDisplayName = (user) => {
  if (!user) return '';
  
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
  
  return '';
};

const getInitialFormData = () => ({
  userName: '',
  date: new Date().toISOString().split('T')[0],
  time: new Date().toTimeString().slice(0, 5),
  chemicals: [],
  equipment_ids: [],
  notes: ''
});

const AddLogEntry = ({ 
  onSave, 
  onCancel, 
  chemicals, 
  equipment, 
  userRole
}) => {
  const [formData, setFormData] = useState(getInitialFormData);
  const [selectedChemicalType, setSelectedChemicalType] = useState('inventory');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { user: authUser } = useAuth();
  const { setUsageLogs, addAuditLog } = useContext(DatabaseContext);

  // Unit helpers (with hierarchy and relative sizes)
  const volumeUnits = ['μL', 'mL', 'L', 'gal'];
  const weightUnits = ['mg', 'g', 'kg', 'oz', 'lb'];
  const VOLUME_SIZE_IN_L = { 'μL': 1e-6, 'mL': 1e-3, 'L': 1, 'gal': 3.78541 };
  const WEIGHT_SIZE_IN_G = { 'mg': 1e-3, 'g': 1, 'kg': 1000, 'oz': 28.3495, 'lb': 453.592 };
  const getUnitFamily = (measure) => (volumeUnits.includes(measure) ? 'volume' : 'weight');
  const getUnitOptions = (measure) => (getUnitFamily(measure) === 'volume' ? volumeUnits : weightUnits);
  const getRemainingUnitOptions = (measure) => {
    if (!measure) return ['mL'];
    const family = getUnitFamily(measure);
    if (family === 'volume') {
      const base = VOLUME_SIZE_IN_L[measure] ?? 1;
      return volumeUnits.filter(u => (VOLUME_SIZE_IN_L[u] ?? 1) <= base);
    } else {
      const base = WEIGHT_SIZE_IN_G[measure] ?? 1;
      return weightUnits.filter(u => (WEIGHT_SIZE_IN_G[u] ?? 1) <= base);
    }
  };
  const getDefaultRemainingUnit = (measure) => {
    // Prefer a smaller unit in the same family for precision
    if (measure === 'L') return 'mL';
    if (measure === 'kg') return 'g';
    return measure || 'mL';
  };

  // Initialize user name
  useEffect(() => {
    const userName = getUserDisplayName(authUser) || '';
    setFormData(prev => ({ ...prev, userName }));
  }, [authUser]);

  // Filter chemicals based on type and sort alphabetically
  const getFilteredChemicals = useCallback(() => {
    const now = new Date();
    
    let filteredChemicals;
    
    switch (selectedChemicalType) {
      case 'expired':
        filteredChemicals = chemicals.filter(chem => {
          if (!chem.expiration_date) return false;
          const expDate = new Date(chem.expiration_date);
          return expDate < now;
        });
        break;
      case 'open':
        filteredChemicals = chemicals.filter(chem => chem.opened === true && chem.current_quantity > 0);
        break;
      case 'inventory':
      default:
        filteredChemicals = chemicals.filter(chem => chem.current_quantity > 0);
        break;
    }

    return filteredChemicals.sort((a, b) => a.name.localeCompare(b.name));
  }, [chemicals, selectedChemicalType]);

  // Event handlers
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleChemicalAdd = (chemicalId) => {
    const chemical = chemicals.find(c => c.id === chemicalId);
    if (!chemical) return;

    const newChemical = {
      chemical_id: chemical.id,
      chemical_name: chemical.name,
      quantity: 1,
      // Use inventory unit of measure (not the combined string)
      unit: chemical.unit_measure || (chemical.unit || '').replace(/^[0-9.]+/, ''),
      opened: false,
      remaining_amount: null,
      remaining_unit: getDefaultRemainingUnit(chemical.unit_measure || 'mL'),
      remaining_location: ''
    };

    setFormData(prev => ({
      ...prev,
      chemicals: [...prev.chemicals, newChemical]
    }));
  };

  const handleChemicalRemove = (index) => {
    setFormData(prev => ({
      ...prev,
      chemicals: prev.chemicals.filter((_, i) => i !== index)
    }));
  };

  const handleChemicalUpdate = (index, field, value) => {
    setFormData(prev => ({
      ...prev,
      chemicals: prev.chemicals.map((chem, i) => 
        i === index ? { 
          ...chem, 
          [field]: field === 'quantity' ? parseInt(value) || 0 : value 
        } : chem
      )
    }));
  };

  const handleEquipmentAdd = (equipmentId) => {
    setFormData(prev => ({
      ...prev,
      equipment_ids: [...prev.equipment_ids, equipmentId]
    }));
  };

  const handleEquipmentRemove = (index) => {
    setFormData(prev => ({
      ...prev,
      equipment_ids: prev.equipment_ids.filter((_, i) => i !== index)
    }));
  };

  const validateForm = () => {
    if (!formData.userName.trim()) {
      setError('Please enter a user name');
      return false;
    }

    if (formData.chemicals.length === 0 && formData.equipment_ids.length === 0) {
      setError('Please add at least one chemical or equipment');
      return false;
    }

    for (const chem of formData.chemicals) {
      if (chem.opened && (!chem.remaining_amount || chem.remaining_amount <= 0)) {
        setError('Please enter a valid remaining amount when container is opened');
        return false;
      }
      if (chem.opened && !chem.remaining_location?.trim()) {
        setError('Please enter storage location for opened containers');
        return false;
      }
    }

    return true;
  };

  const createOpenedChemicalEntry = async (originalChemical, chemUsage) => {
    try {
      // Build DB-ready payload for opened container using new schema
      const newChemicalData = {
        name: `${originalChemical.name} (Opened)`,
        batch_number: `${originalChemical.batch_number}`,
        brandname: originalChemical.brandname || originalChemical.brand || 'N/A',
        // Represent the remaining content as this opened container's unit size
        volume_per_unit: parseFloat(chemUsage.remaining_amount) || 0,
        unit_measure: chemUsage.remaining_unit || originalChemical.unit_measure || 'mL',
        initial_quantity: 1,
        current_quantity: 1,
        expiration_date: originalChemical.expiration_date,
        date_of_arrival: new Date().toISOString().split('T')[0],
        location: chemUsage.opened ? (chemUsage.remaining_location || 'Unknown') : 'Unknown',
        ghs_symbols: originalChemical.ghs_symbols,
        safety_class: originalChemical.safety_class,
        physical_state: originalChemical.physical_state,
        opened: true,
        remaining_amount: parseFloat(chemUsage.remaining_amount) || 0,
        parent_chemical_id: originalChemical.id
      };

      console.log('Creating opened chemical entry:', newChemicalData);
      const newChemical = await createChemical(newChemicalData);
      console.log('✅ Opened chemical created:', newChemical);

      return newChemical;
    } catch (error) {
      console.error('❌ Error creating opened chemical entry:', error);
      throw new Error('Failed to create opened chemical entry');
    }
  };

  const prepareUsageData = () => {
    const dateTime = new Date(`${formData.date}T${formData.time}`);
    
    return {
      user_id: authUser?.id || null,
      user_name: formData.userName,
      date: dateTime.toISOString(),
      notes: formData.notes || null,
      equipment_ids: formData.equipment_ids,
      chemical_usages: formData.chemicals.map(chemUsage => ({
        chemical_id: chemUsage.chemical_id,
        quantity: parseInt(chemUsage.quantity),
        unit: chemUsage.unit || '',
        opened: chemUsage.opened || false,
        remaining_amount: chemUsage.opened && chemUsage.remaining_amount ? 
          parseFloat(chemUsage.remaining_amount) : null,
        // pass through for downstream use (not stored in chemical_usage table)
        remaining_unit: chemUsage.remaining_unit || null,
        remaining_location: chemUsage.remaining_location || null
      }))
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!validateForm()) return;

    try {
      setLoading(true);
      setError('');

      const usageData = prepareUsageData();
      
      // Prepare response data immediately
      const dateTime = new Date(`${formData.date}T${formData.time}`);
      const optimisticLog = {
        id: `temp-${Date.now()}`,
        user_name: formData.userName,
        date: dateTime.toISOString(),
        chemicals: formData.chemicals,
        equipment: equipment.filter(eq => formData.equipment_ids.includes(eq.id)),
        notes: formData.notes,
        created_at: new Date().toISOString()
      };

      // Close modal/form immediately (don't wait for all API calls)
      setLoading(false);
      onSave(optimisticLog);

      // Execute all operations in background (don't await)
      (async () => {
        try {
          // Step 1: Log the usage FIRST (this will update quantities via DB trigger or service)
          console.log('📋 Logging usage...');
          const createdLog = await logChemicalUsage(usageData);
          console.log('✅ Usage logged', createdLog);

          // Step 2: Manually update local chemical quantities to reflect usage immediately
          console.log('📦 Updating local chemical quantities...');
          formData.chemicals.forEach((chemUsage) => {
            const originalChemical = chemicals.find(c => c.id === chemUsage.chemical_id);
            if (originalChemical) {
              const quantityUsed = parseInt(chemUsage.quantity) || 0;
              const currentQty = parseInt(originalChemical.current_quantity) || 0;
              const newQuantity = Math.max(0, currentQty - quantityUsed);
              console.log(`Local update: ${originalChemical.name}: ${currentQty} - ${quantityUsed} = ${newQuantity}`);
            }
          });
          console.log('✅ Local quantities updated');

          // Step 3: For each opened container, create an opened chemical entry
          try {
            const openedToCreate = formData.chemicals.filter(c => c.opened && c.remaining_amount);
            for (const chemUsage of openedToCreate) {
              const originalChemical = chemicals.find(c => c.id === chemUsage.chemical_id);
              if (originalChemical) {
                await createOpenedChemicalEntry(originalChemical, chemUsage);
              }
            }
          } catch (openedErr) {
            console.error('Failed creating opened chemicals:', openedErr);
          }

          // Replace optimistic log in context (if present) or add if missing
          try {
            if (createdLog) {
              console.log('🔄 Replacing optimistic log with real log:', createdLog);
              setUsageLogs(prev => {
                console.log('📊 Current usage logs before replacement:', prev.length);
                
                // Remove ONLY temp items that match this log (by date + user_name)
                const withoutMatchingTemp = prev.filter(log => {
                  // Always keep non-temp items (real items from DB)
                  if (!log.id || typeof log.id !== 'string' || !log.id.startsWith('temp-')) {
                    return true;
                  }
                  // Remove temp items that match
                  const shouldRemove = (log.date === createdLog.date || log.date === optimisticLog.date) && 
                                      (log.user_name === createdLog.user_name || log.user_name === optimisticLog.user_name);
                  if (shouldRemove) {
                    console.log('🗑️ Removing temp log:', log.id);
                  }
                  return !shouldRemove;
                });
                
                console.log('📊 After removing temp logs:', withoutMatchingTemp.length);
                
                // Check if the real item already exists (from real-time subscription)
                const realLogExists = withoutMatchingTemp.some(l => l.id === createdLog.id);
                console.log('✅ Real log exists from real-time?', realLogExists);
                
                // If real log doesn't exist yet, add it from API response
                if (!realLogExists) {
                  console.log('➕ Adding real log from API response');
                  return [createdLog, ...withoutMatchingTemp];
                }
                
                // Real log already exists from real-time, just return the cleaned list
                console.log('✓ Real log already in list from real-time');
                return withoutMatchingTemp;
              });
            }
          } catch (err) {
            console.error('Error integrating created log into context:', err);
          }

          // Add audit log
          if (addAuditLog && createdLog) {
            addAuditLog({
              type: 'usage_log',
              action: 'add',
              item_name: `Usage Log by ${formData.userName}`,
              user_role: userRole,
              user_name: formData.userName,
              details: {
                chemicalsUsed: formData.chemicals.length,
                equipmentUsed: formData.equipment_ids.length,
                date: formData.date
              }
            });
          }

          console.log('🎉 Log entry created successfully!');
        } catch (backgroundError) {
          console.error('❌ Error in background operations:', backgroundError);
        }
      })();

    } catch (error) {
      console.error('❌ Error creating log entry:', error);
      setError(error.message || 'Failed to create log entry. Please try again.');
      setLoading(false);
    }
  };

  // Render chemical form
  const renderChemicalForm = (chemUsage, index) => {
    const chemical = chemicals.find(c => c.id === chemUsage.chemical_id);
    
    return (
      <div key={index} className="bg-gray-50 p-4 rounded-lg mb-4">
        <div className="flex items-center justify-between mb-3">
          <h4 className="font-semibold">{chemical?.name}</h4>
          <button
            type="button"
            onClick={() => handleChemicalRemove(index)}
            className="text-red-600 hover:text-red-800"
            disabled={loading}
          >
            <X size={16} />
          </button>
        </div>
        
        <div className="grid grid-cols-2 gap-4 mb-3">
          <div>
            <label className="form-label">Quantity</label>
            <input
              type="number"
              min="1"
              max={chemical?.current_quantity}
              value={chemUsage.quantity}
              onChange={(e) => handleChemicalUpdate(index, 'quantity', e.target.value)}
              className="form-input"
              disabled={loading}
              required
            />
          </div>
          <div>
            <label className="form-label">Unit</label>
            <input
              type="text"
              value={chemUsage.unit}
              readOnly
              className="form-input bg-gray-100"
              placeholder="mL, g, etc."
              disabled={loading}
            />
          </div>
        </div>

        <div className="space-y-3">
          <label className="flex items-center">
            <input
              type="checkbox"
              checked={chemUsage.opened || false}
              onChange={(e) => handleChemicalUpdate(index, 'opened', e.target.checked)}
              className="mr-2"
              disabled={loading}
            />
            <span className="text-sm">Container opened</span>
          </label>

          {chemUsage.opened && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="form-label">Remaining Amount</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={chemUsage.remaining_amount || ''}
                    onChange={(e) => handleChemicalUpdate(index, 'remaining_amount', e.target.value)}
                    className="form-input"
                    placeholder="0.0"
                    disabled={loading}
                  />
                </div>
                <div>
                  <label className="form-label">Remaining Unit</label>
                  <select
                    className="form-select"
                    value={chemUsage.remaining_unit || ''}
                    onChange={(e) => handleChemicalUpdate(index, 'remaining_unit', e.target.value)}
                    disabled={loading}
                  >
                    {(getRemainingUnitOptions((chemicals.find(c => c.id === chemUsage.chemical_id)?.unit_measure) || chemUsage.unit)).map(u => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="form-label">Storage Location</label>
                <input
                  type="text"
                  value={chemUsage.remaining_location || ''}
                  onChange={(e) => handleChemicalUpdate(index, 'remaining_location', e.target.value)}
                  className="form-input"
                  placeholder="Where is the remaining chemical stored?"
                  disabled={loading}
                />
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  const getSelectedEquipment = () => {
    return equipment.filter(eq => formData.equipment_ids.includes(eq.id));
  };

  const filteredChemicals = getFilteredChemicals();
  const selectedEquipment = getSelectedEquipment();

  return (
    <div className="p-6">
      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="error-message">
            {error}
          </div>
        )}

        {/* Basic Information */}
        <BasicInfoSection formData={formData} onInputChange={handleInputChange} loading={loading} />

        {/* Chemicals Section */}
        <ChemicalsSection
          selectedChemicalType={selectedChemicalType}
          onChemicalTypeChange={setSelectedChemicalType}
          filteredChemicals={filteredChemicals}
          onChemicalAdd={handleChemicalAdd}
          chemicals={formData.chemicals}
          renderChemicalForm={renderChemicalForm}
          loading={loading}
        />

        {/* Equipment Section */}
        <EquipmentSection
          equipment={equipment}
          selectedEquipment={selectedEquipment}
          onEquipmentAdd={handleEquipmentAdd}
          onEquipmentRemove={handleEquipmentRemove}
          loading={loading}
        />

        {/* Notes */}
        <NotesSection formData={formData} onInputChange={handleInputChange} loading={loading} />

        {/* Action Buttons */}
        <ActionButtons loading={loading} onCancel={onCancel} />
      </form>
    </div>
  );
};

// Sub-components
const BasicInfoSection = ({ formData, onInputChange, loading }) => (
  <div className="bg-gray-50 p-4 rounded-lg">
    <h3 className="font-semibold mb-4">Basic Information</h3>
    <div className="grid grid-cols-2 gap-4">
      <FormField
        label="User"
        icon={User}
        name="userName"
        value={formData.userName}
        onChange={onInputChange}
        type="text"
        required
        disabled={loading}
      />
      <FormField
        label="Date"
        icon={Calendar}
        name="date"
        value={formData.date}
        onChange={onInputChange}
        type="date"
        required
        disabled={loading}
      />
      <FormField
        label="Time"
        name="time"
        value={formData.time}
        onChange={onInputChange}
        type="time"
        required
        disabled={loading}
      />
    </div>
  </div>
);

const ChemicalsSection = ({
  selectedChemicalType,
  onChemicalTypeChange,
  filteredChemicals,
  onChemicalAdd,
  chemicals,
  renderChemicalForm,
  loading
}) => (
  <div className="bg-gray-50 p-4 rounded-lg">
    <div className="flex items-center justify-between mb-4">
      <h3 className="font-semibold flex items-center">
        <FlaskConical size={16} className="mr-2" />
        Chemicals Used
      </h3>
      
      <ChemicalTypeFilter
        selectedType={selectedChemicalType}
        onTypeChange={onChemicalTypeChange}
        disabled={loading}
      />
    </div>

    <ChemicalSelector
      chemicals={filteredChemicals}
      onChemicalAdd={onChemicalAdd}
      disabled={loading}
    />

    {chemicals.map((chemUsage, index) => renderChemicalForm(chemUsage, index))}
  </div>
);

const ChemicalTypeFilter = ({ selectedType, onTypeChange, disabled }) => (
  <div className="flex space-x-2">
    {CHEMICAL_TYPES.map(type => (
      <label key={type.value} className="flex items-center">
        <input
          type="radio"
          value={type.value}
          checked={selectedType === type.value}
          onChange={(e) => onTypeChange(e.target.value)}
          className="mr-1"
          disabled={disabled}
        />
        <span className="text-sm">{type.label}</span>
      </label>
    ))}
  </div>
);

const ChemicalSelector = ({ chemicals, onChemicalAdd, disabled }) => (
  <div className="mb-4">
    <select
      onChange={(e) => {
        if (e.target.value) {
          onChemicalAdd(e.target.value);
          e.target.value = '';
        }
      }}
      className="form-select"
      disabled={disabled}
    >
      <option value="">Select chemical to add...</option>
      {chemicals.map(chem => (
        <option key={chem.id} value={chem.id}>
          {chem.name} - {chem.batch_number} ({chem.current_quantity} available)
        </option>
      ))}
    </select>
  </div>
);

const EquipmentSection = ({
  equipment,
  selectedEquipment,
  onEquipmentAdd,
  onEquipmentRemove,
  loading
}) => (
  <div className="bg-gray-50 p-4 rounded-lg">
    <h3 className="font-semibold mb-4 flex items-center">
      <Microscope size={16} className="mr-2" />
      Equipment Used
    </h3>

    <EquipmentSelector
      equipment={equipment}
      onEquipmentAdd={onEquipmentAdd}
      disabled={loading}
    />

    {selectedEquipment.map((eq, index) => (
      <EquipmentItem
        key={eq.id}
        equipment={eq}
        onRemove={() => onEquipmentRemove(index)}
        disabled={loading}
      />
    ))}
  </div>
);

const EquipmentSelector = ({ equipment, onEquipmentAdd, disabled }) => (
  <div className="mb-4">
    <select
      onChange={(e) => {
        if (e.target.value) {
          onEquipmentAdd(e.target.value);
          e.target.value = '';
        }
      }}
      className="form-select"
      disabled={disabled}
    >
      <option value="">Select equipment to add...</option>
      {equipment.filter(eq => eq.status === 'Available').map(eq => (
        <option key={eq.id} value={eq.id}>
          {eq.name} - {eq.serial_id}
        </option>
      ))}
    </select>
  </div>
);

const EquipmentItem = ({ equipment, onRemove, disabled }) => (
  <div className="bg-white p-3 rounded border mb-2 flex justify-between items-center">
    <div>
      <p className="font-medium">{equipment.name}</p>
      {equipment.serial_id && (
        <p className="text-sm text-gray-600">Serial: {equipment.serial_id}</p>
      )}
      {equipment.location && (
        <p className="text-sm text-gray-600">Location: {equipment.location}</p>
      )}
    </div>
    <button
      type="button"
      onClick={onRemove}
      className="text-red-600 hover:text-red-800"
      disabled={disabled}
    >
      <X size={16} />
    </button>
  </div>
);

const NotesSection = ({ formData, onInputChange, loading }) => (
  <div className="form-group">
    <label className="form-label">Notes</label>
    <textarea
      name="notes"
      value={formData.notes}
      onChange={onInputChange}
      className="form-input h-24"
      placeholder="Additional notes about this usage..."
      disabled={loading}
    />
  </div>
);

const ActionButtons = ({ loading, onCancel }) => (
  <div className="flex justify-end space-x-3 pt-4 border-t">
    <button
      type="button"
      onClick={onCancel}
      className="form-button bg-gray-500"
      disabled={loading}
    >
      <X size={16} className="mr-1" />
      Cancel
    </button>
    <button
      type="submit"
      className="form-button"
      disabled={loading}
    >
      <Save size={16} className="mr-1" />
      {loading ? 'Saving...' : 'Save Log Entry'}
    </button>
  </div>
);

const FormField = ({ label, icon: Icon, ...props }) => (
  <div className="form-group">
    <label className="form-label">
      {Icon && <Icon size={16} className="inline mr-1" />}
      {label}
    </label>
    <input
      className="form-input"
      {...props}
    />
  </div>
);

export default AddLogEntry;