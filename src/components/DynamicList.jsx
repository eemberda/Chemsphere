import React, { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { Search, Download, Upload, ArrowUp, ArrowDown, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase/supabaseClient'; 
import { schemaService } from '../services/schemaService';

/**
 * Universal dynamic list component that works with any table
 */
const DynamicList = ({ 
  tableName, 
  filterCondition = null,
  setSelectedItem, 
  setCurrentView, 
  userRole 
}) => {
  const [data, setData] = useState([]);
  const [schema, setSchema] = useState(null);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterValue, setFilterValue] = useState('all');
  const [sortField, setSortField] = useState('created_at');
  const [sortDirection, setSortDirection] = useState('desc');

  // Fetch schema and configuration
  useEffect(() => {
    const loadSchema = async () => {
      const tableSchema = await schemaService.getTableSchema(tableName);
      const tableConfig = schemaService.getTableConfig(tableName);
      
      setSchema(tableSchema);
      setConfig(tableConfig);
      
      // Set default sort field
      if (tableConfig.dateField) {
        setSortField(tableConfig.dateField);
      }
    };
    
    loadSchema();
  }, [tableName]);

  // Fetch data from table
  const fetchData = async () => {
    try {
      setLoading(true);
      let query = supabase.from(tableName).select('*');
      
      // Apply filter condition (e.g., expired items)
      if (filterCondition) {
        query = filterCondition(query);
      }
      
      // Apply sorting
      query = query.order(sortField, { ascending: sortDirection === 'asc' });
      
      const { data: result, error } = await query;
      
      if (error) throw error;
      setData(result || []);
      setError('');
    } catch (err) {
      console.error(`Error fetching ${tableName}:`, err);
      setError(`Failed to load ${tableName}`);
    } finally {
      setLoading(false);
    }
  };

  // Initial data load
  useEffect(() => {
    if (schema) {
      fetchData();
    }
  }, [schema, sortField, sortDirection]);

  // Set up real-time subscription
  useEffect(() => {
    if (!schema) return;

    const subscription = supabase
      .channel(`${tableName}-realtime`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: tableName
        },
        (payload) => {
          console.log(`${tableName} change:`, payload.eventType);
          
          if (payload.eventType === 'INSERT') {
            setData(prev => [payload.new, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            setData(prev => 
              prev.map(item => item.id === payload.new.id ? payload.new : item)
            );
          } else if (payload.eventType === 'DELETE') {
            setData(prev => 
              prev.filter(item => item.id !== payload.old.id)
            );
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log(`Real-time active for ${tableName}`);
        }
      });

    return () => {
      subscription.unsubscribe();
    };
  }, [schema, tableName]);

  // Filter data based on search and filters
  const filteredData = data.filter(item => {
    // Search filter
    if (searchTerm && config?.searchableFields) {
      const matchesSearch = config.searchableFields.some(field => {
        const value = item[field];
        return value && value.toString().toLowerCase().includes(searchTerm.toLowerCase());
      });
      if (!matchesSearch) return false;
    }
    
    // Custom filter
    if (filterValue !== 'all' && config?.filterFields?.length > 0) {
      const filterField = config.filterFields[0]; // Use first filter field
      if (item[filterField] !== filterValue) return false;
    }
    
    return true;
  });

  // Get unique filter values
  const getFilterOptions = () => {
    if (!config?.filterFields?.length) return [];
    
    const filterField = config.filterFields[0];
    const uniqueValues = [...new Set(data.map(item => item[filterField]))];
    return uniqueValues.filter(Boolean);
  };

  // Render field value with appropriate formatting
  const renderFieldValue = (value, column) => {
    if (value === null || value === undefined) return '-';
    
    // Date formatting
    if (column.type.includes('timestamp') || column.type === 'date') {
      try {
        return format(new Date(value), 'yyyy-MM-dd');
      } catch {
        return value;
      }
    }
    
    // Boolean formatting
    if (column.type === 'boolean') {
      return value ? '✓' : '✗';
    }
    
    // Array/JSON formatting
    if (Array.isArray(value)) {
      return value.join(', ');
    }
    
    if (typeof value === 'object') {
      return JSON.stringify(value);
    }
    
    return value;
  };

  // Export to CSV
  const handleExport = () => {
    try {
      const csvHeaders = schema.columns
        .filter(col => schemaService.isListViewColumn(col.name, col.type))
        .map(col => schemaService.getDisplayName(col.name))
        .join(',');
      
      const csvRows = filteredData.map(item => 
        schema.columns
          .filter(col => schemaService.isListViewColumn(col.name, col.type))
          .map(col => {
            const value = renderFieldValue(item[col.name], col);
            return `"${value}"`;
          })
          .join(',')
      );
      
      const csv = [csvHeaders, ...csvRows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${tableName}-${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export failed:', err);
      setError('Failed to export data');
    }
  };

  // Handle item click
  const handleItemClick = (item) => {
    if (!loading) {
      setSelectedItem({ ...item, type: tableName }, tableName);
      setCurrentView('detail');
    }
  };

  if (loading || !schema || !config) {
    return <div className="flex justify-center items-center h-full">Loading...</div>;
  }

  if (error) {
    return (
      <div className="flex items-center gap-2 text-red-500 p-4">
        <AlertCircle size={20} />
        {error}
      </div>
    );
  }

  // Get display columns
  const displayColumns = schema.columns.filter(col => 
    schemaService.isListViewColumn(col.name, col.type)
  ).slice(0, 4); // Show max 4 columns in card view

  return (
    <div>
      {/* Header */}
      <div className="list-header">
        <div>
          <h1 className="list-title">{config.displayName}</h1>
          <p className="text-sm text-gray-600 mt-1">
            Total Items: {data.length}
            {filteredData.length !== data.length && (
              <span className="ml-2">• Filtered: {filteredData.length}</span>
            )}
          </p>
        </div>
      </div>

      <div className="list-container">
        {/* Search Bar */}
        <div className="search-row">
          <div className="autocomplete-container">
            <div className="search-container">
              <Search className="search-icon" />
              <input
                type="text"
                placeholder={`Search ${config.displayName.toLowerCase()}...`}
                className="search-input"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Filter and Sort Row */}
        <div className="filter-sort-row">
          {/* Filter dropdown */}
          {getFilterOptions().length > 0 && (
            <select 
              className="filter-select"
              value={filterValue}
              onChange={(e) => setFilterValue(e.target.value)}
            >
              <option value="all">All {config.filterFields[0]}</option>
              {getFilterOptions().map(option => (
                <option key={option} value={option}>
                  {schemaService.getDisplayName(option)}
                </option>
              ))}
            </select>
          )}
          
          {/* Sort field dropdown */}
          <select 
            className="filter-select"
            value={sortField}
            onChange={(e) => setSortField(e.target.value)}
          >
            {config.sortOptions.map(option => (
              <option key={option.value} value={option.value}>
                Sort by {option.label}
              </option>
            ))}
          </select>
          
          {/* Sort direction button */}
          <button 
            className="sort-direction-button"
            onClick={() => setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')}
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
          
          {/* Export button */}
          <button className="export-button" onClick={handleExport}>
            <Download className="import-export-icon" />
            <span>Export</span>
          </button>
        </div>

        {/* Data List */}
        <div className="chemicals-list">
          {filteredData.map(item => (
            <div 
              key={item.id} 
              className="chemical-card"
              onClick={() => handleItemClick(item)}
            >
              {/* Primary info */}
              <div className="chemical-main-info">
                <h3 className="chemical-name">
                  {item[config.primaryDisplay] || 'Unnamed'}
                </h3>
                {config.secondaryDisplay && item[config.secondaryDisplay] && (
                  <p className="chemical-meta">{item[config.secondaryDisplay]}</p>
                )}
              </div>
              
              {/* Details */}
              <div className="chemical-details">
                {displayColumns.map(col => (
                  <p key={col.name} className="chemical-detail-item">
                    <span className="detail-label">
                      {schemaService.getDisplayName(col.name)}:
                    </span>
                    <span className="detail-value">
                      {renderFieldValue(item[col.name], col)}
                    </span>
                  </p>
                ))}
              </div>
            </div>
          ))}
          
          {filteredData.length === 0 && (
            <p className="no-data">
              {data.length === 0 
                ? `No ${config.displayName.toLowerCase()} found` 
                : 'No items match your search'}
            </p>
          )}
        </div>

        {/* Footer */}
        {data.length > 0 && (
          <div className="mt-4 text-sm text-gray-600">
            Showing {filteredData.length} of {data.length} items
          </div>
        )}
      </div>
    </div>
  );
};

export default DynamicList;