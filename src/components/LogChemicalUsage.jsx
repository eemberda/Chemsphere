// src/components/LogChemicalUsage.jsx
import React, { useState, useEffect, useContext } from 'react';
import { Search, Plus, Download, ArrowUp, ArrowDown, Calendar, User, FlaskConical, Microscope, MapPin } from 'lucide-react';
import { DatabaseContext } from '../contexts/DatabaseContext';
import { useAuth } from '../contexts/AuthContext';
import AddLogEntry from './AddLogEntry';
import Modal from './Modal';
import { exportToCSV } from '../utils/helpers';
import { generateUsageReportPDF } from '../services/pdfService';

const LogChemicalUsage = ({ setCurrentView, userRole, onViewLogDetail }) => {
  const { chemicals, equipment, usageLogs, setUsageLogs, loading: contextLoading } = useContext(DatabaseContext);
  const { user: authUser } = useAuth();
  
  // State
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('all');
  const [sortDirection, setSortDirection] = useState('desc');
  const [showAddModal, setShowAddModal] = useState(false);
  const [autocompleteSuggestions, setAutocompleteSuggestions] = useState([]);
  const [showAutocomplete, setShowAutocomplete] = useState(false);

  // Filter and sort logs from context
  const filteredLogs = (usageLogs || []).filter(log => {
    const matchesSearch = searchTerm === '' || 
      (log.userName || log.user_name)?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.notes?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.location?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.chemicals?.some(chem => 
        (chem.name || chem.chemical_name)?.toLowerCase().includes(searchTerm.toLowerCase())
      ) ||
      log.equipment?.some(eq => 
        eq.name?.toLowerCase().includes(searchTerm.toLowerCase())
      );

    const logDate = new Date(log.date);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const lastWeek = new Date(today);
    lastWeek.setDate(lastWeek.getDate() - 7);

    const matchesDate = dateFilter === 'all' ||
      (dateFilter === 'today' && logDate.toDateString() === today.toDateString()) ||
      (dateFilter === 'yesterday' && logDate.toDateString() === yesterday.toDateString()) ||
      (dateFilter === 'last-week' && logDate >= lastWeek && logDate <= today);

    return matchesSearch && matchesDate;
  });

  const sortedLogs = [...filteredLogs].sort((a, b) => {
    const dateA = new Date(a.date);
    const dateB = new Date(b.date);
    return sortDirection === 'asc' ? dateA - dateB : dateB - dateA;
  });

  // Search with autocomplete
  const handleSearchChange = (e) => {
    const value = e.target.value;
    setSearchTerm(value);
    
    if (value.length > 2) {
      const suggestions = (usageLogs || []).filter(log => 
        (log.userName || log.user_name)?.toLowerCase().includes(value.toLowerCase()) ||
        log.chemicals?.some(chem => 
          (chem.name || chem.chemical_name)?.toLowerCase().includes(value.toLowerCase())
        )
      ).slice(0, 5);
      
      setAutocompleteSuggestions(suggestions);
      setShowAutocomplete(true);
    } else {
      setShowAutocomplete(false);
    }
  };

  const selectAutocomplete = (log) => {
    setSearchTerm(log.userName || log.user_name || '');
    setAutocompleteSuggestions([]);
    setShowAutocomplete(false);
  };

  // Export functionality
  const handleExport = () => {
    const exportData = sortedLogs.map(log => ({
      'Log ID': log.id,
      'User': log.userName || log.user_name,
      'Date': new Date(log.date).toLocaleDateString(),
      'Time': new Date(log.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      'Location': log.location || '',
      'Notes': log.notes || '',
      'Chemicals': log.chemicals?.map(chem => {
        const name = chem.name || chem.chemical_name;
        const qtyPart = `${chem.quantity} ${chem.unit || ''}`.trim();
        const remPart = chem.opened && chem.remaining_amount != null
          ? `; remaining ${chem.remaining_amount} ${chem.remaining_unit || ''}`.trim()
          : '';
        return `${name} (${qtyPart}${remPart})`;
      }).join('; ') || '',
      'Remaining (Opened Only)': log.chemicals?.filter(c => c.opened && c.remaining_amount != null)
        .map(c => `${c.name || c.chemical_name}: ${c.remaining_amount} ${c.remaining_unit || ''}`)
        .join('; ') || '',
      'Equipment': log.equipment?.map(eq => eq.name).join('; ') || '',
      'Created At': new Date(log.created_at).toLocaleString()
    }));
    
    exportToCSV(exportData, 'chemical_usage_logs');
  };

  const handleExportPDF = () => {
    const rangeText = sortedLogs.length > 0
      ? `${new Date(sortedLogs[sortedLogs.length - 1].date).toLocaleDateString()} - ${new Date(sortedLogs[0].date).toLocaleDateString()}`
      : null;
    generateUsageReportPDF(sortedLogs, { title: 'Usage Logs Summary', generatedByUser: authUser, dateRange: rangeText });
  };

  // Handle adding new log
  const handleAddLog = (newLog) => {
    try {
      // Optimistically add the new log to UI immediately. The AddLogEntry component
      // performs the actual database insertion in the background; real-time updates
      // will reconcile any differences later.
      if (setUsageLogs) {
        setUsageLogs(prev => [newLog, ...prev]);
      }

      setShowAddModal(false);
    } catch (error) {
      console.error('Failed to process new log (optimistic):', error);
    }
  };

  // Handle card click to view details
  const handleLogClick = (log) => {
    if (onViewLogDetail) {
      onViewLogDetail(log, 'log-usage');
    } else {
      console.warn('onViewLogDetail not provided, using setCurrentView fallback');
      setCurrentView('log-detail', log);
    }
  };

  // Format date for display
  const formatDateTime = (dateString) => {
    const date = new Date(dateString);
    return {
      date: date.toLocaleDateString(),
      time: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
  };

  // Get chemical name safely
  const getChemicalName = (chem) => {
    return chem.name || chem.chemical_name || 'Unknown Chemical';
  };

  // Get equipment name safely
  const getEquipmentName = (eq) => {
    return eq.name || 'Unknown Equipment';
  };

  // Render log card
  const renderLogCard = (log) => {
    const { date, time } = formatDateTime(log.date);
    
    return (
      <div 
        key={log.id} 
        className="usage-log-item"
        onClick={() => handleLogClick(log)}
      >
        {/* Left side - Main content */}
        <div className="usage-log-content">
          <h3 className="usage-log-user">Log by: {log.userName || log.user_name}</h3>
          
          {/* Location */}
          {log.location && (
            <div className="usage-log-location">
              <MapPin size={14} />
              <span>{log.location}</span>
            </div>
          )}
          
          {/* Chemicals used */}
          {log.chemicals && log.chemicals.length > 0 && (
            <div className="usage-log-chemicals">
              <FlaskConical size={14} />
              <span>
                <strong>Chemicals:</strong> {log.chemicals.map(chem => {
                  const qtyPart = `${chem.quantity} ${chem.unit || ''}`.trim();
                  const remPart = chem.opened && chem.remaining_amount != null
                    ? `; remaining ${chem.remaining_amount} ${chem.remaining_unit || ''}`.trim()
                    : '';
                  return `${getChemicalName(chem)} (${qtyPart}${remPart})`;
                }).join(', ')}
              </span>
            </div>
          )}
          
          {/* Equipment used */}
          {log.equipment && log.equipment.length > 0 && (
            <div className="usage-log-equipment">
              <Microscope size={14} />
              <span>
                <strong>Equipment:</strong> {log.equipment.map(eq => getEquipmentName(eq)).join(', ')}
              </span>
            </div>
          )}
          
          {/* Notes preview */}
          {log.notes && (
            <div className="usage-log-notes">
              <strong>Notes:</strong> {log.notes}
            </div>
          )}
        </div>
        
        {/* Right side - Date and time */}
        <div className="usage-log-datetime">
          <div className="usage-log-date">{date}</div>
          <div className="usage-log-time">{time}</div>
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="list-header">
        <div>
          <h1 className="list-title">Usage Logs</h1>
          <p className="text-sm text-gray-600 mt-1">
            Total Log Entries: {(usageLogs || []).length}
          </p>
        </div>
        <button 
          onClick={() => setShowAddModal(true)}
          className="add-button"
          disabled={contextLoading}
        >
          <Plus className="add-button-icon" />
          {contextLoading ? 'Loading...' : 'Add Log Entry'}
        </button>
      </div>

      <Modal 
        isOpen={showAddModal} 
        onClose={() => setShowAddModal(false)}
        title="Add New Usage Log"
      >
        <AddLogEntry 
          onSave={handleAddLog}
          onCancel={() => setShowAddModal(false)}
          chemicals={chemicals}
          equipment={equipment}
          userRole={userRole}
        />
      </Modal>

      <div className="list-container">
        {/* Search Bar */}
        <div className="search-row">
          <div className="autocomplete-container">
            <div className="search-container">
              <Search className="search-icon" />
              <input
                type="text"
                placeholder="Search logs by user, chemical, equipment, location, or notes..."
                className="search-input"
                value={searchTerm}
                onChange={handleSearchChange}
                onFocus={() => searchTerm.length > 2 && setShowAutocomplete(true)}
                onBlur={() => setTimeout(() => setShowAutocomplete(false), 200)}
                disabled={contextLoading}
              />
            </div>
            {showAutocomplete && autocompleteSuggestions.length > 0 && (
              <div className="autocomplete-dropdown">
                {autocompleteSuggestions.map(log => (
                  <div 
                    key={log.id} 
                    className="autocomplete-item"
                    onClick={() => selectAutocomplete(log)}
                  >
                    {log.userName || log.user_name} - {formatDateTime(log.date).date}
                    {log.location && ` - ${log.location}`}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Filter and Sort Row */}
        <div className="filter-sort-row">
          <select 
            className="filter-select"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            disabled={contextLoading}
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="last-week">Last 7 Days</option>
          </select>
          
          <button 
            className="sort-direction-button"
            onClick={() => setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')}
            disabled={contextLoading}
          >
            {sortDirection === 'asc' ? (
              <>
                <ArrowUp className="sort-arrow" />
                Ascending
              </>
            ) : (
              <>
                <ArrowDown className="sort-arrow" />
                Descending
              </>
            )}
          </button>
          
          <div className="import-export-buttons">
            <button 
              className="export-button" 
              onClick={handleExport}
              disabled={contextLoading}
            >
              <Download className="import-export-icon" />
              <span>Export logs summary</span>
            </button>
            <button 
              className="export-button ml-2" 
              onClick={handleExportPDF}
              disabled={contextLoading}
            >
              <Download className="import-export-icon" />
              <span>Export Summary Report</span>
            </button>
          </div>
        </div>

        {/* Logs List */}
        <div className="equipment-list">
          {contextLoading && (usageLogs || []).length === 0 ? (
            <p className="no-data">Loading usage logs...</p>
          ) : (
            sortedLogs.map(renderLogCard)
          )}
          
          {!contextLoading && sortedLogs.length === 0 && (
            <p className="no-data">
              {(usageLogs || []).length === 0 ? 'No usage logs found' : 'No logs match your search'}
            </p>
          )}
        </div>
      </div>
    </>
  );
};

export default LogChemicalUsage;