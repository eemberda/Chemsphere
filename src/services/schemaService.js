import { supabase } from '../lib/supabase/supabaseClient';

/**
 * Service to fetch and manage database schema dynamically
 */
export const schemaService = {
  /**
   * Fetch all tables in the public schema
   */
  async getTables() {
    try {
      const { data, error } = await supabase.rpc('get_tables');
      
      if (error) {
        // Fallback: Query information_schema directly
        const { data: tables, error: schemaError } = await supabase
          .from('information_schema.tables')
          .select('table_name')
          .eq('table_schema', 'public')
          .neq('table_name', 'schema_migrations');
        
        if (schemaError) throw schemaError;
        return tables.map(t => t.table_name);
      }
      
      return data;
    } catch (err) {
      console.error('Error fetching tables:', err);
      return [];
    }
  },

  /**
   * Fetch columns for a specific table
   */
  async getTableColumns(tableName) {
    try {
      const { data, error } = await supabase.rpc('get_table_columns', {
        table_name: tableName
      });
      
      if (error) {
        // Fallback: Query information_schema directly
        const { data: columns, error: schemaError } = await supabase
          .from('information_schema.columns')
          .select('column_name, data_type, is_nullable, column_default')
          .eq('table_schema', 'public')
          .eq('table_name', tableName)
          .order('ordinal_position');
        
        if (schemaError) throw schemaError;
        
        return columns.map(col => ({
          name: col.column_name,
          type: col.data_type,
          nullable: col.is_nullable === 'YES',
          default: col.column_default
        }));
      }
      
      return data;
    } catch (err) {
      console.error(`Error fetching columns for ${tableName}:`, err);
      return [];
    }
  },

  /**
   * Fetch complete schema for a table including relationships
   */
  async getTableSchema(tableName) {
    try {
      const columns = await this.getTableColumns(tableName);
      
      // Get primary key
      const { data: pkData } = await supabase
        .from('information_schema.table_constraints')
        .select('constraint_name')
        .eq('table_name', tableName)
        .eq('constraint_type', 'PRIMARY KEY')
        .single();
      
      // Get foreign keys
      const { data: fkData } = await supabase
        .from('information_schema.table_constraints')
        .select('constraint_name')
        .eq('table_name', tableName)
        .eq('constraint_type', 'FOREIGN KEY');
      
      return {
        tableName,
        columns,
        primaryKey: pkData?.constraint_name,
        foreignKeys: fkData || []
      };
    } catch (err) {
      console.error(`Error fetching schema for ${tableName}:`, err);
      return null;
    }
  },

  /**
   * Fetch data from any table with optional filters
   */
  async getTableData(tableName, options = {}) {
    try {
      let query = supabase.from(tableName).select('*');
      
      // Apply filters
      if (options.filters) {
        Object.entries(options.filters).forEach(([column, value]) => {
          query = query.eq(column, value);
        });
      }
      
      // Apply sorting
      if (options.sortBy) {
        query = query.order(options.sortBy, {
          ascending: options.sortDirection === 'asc'
        });
      }
      
      // Apply limit
      if (options.limit) {
        query = query.limit(options.limit);
      }
      
      const { data, error } = await query;
      
      if (error) throw error;
      return data || [];
    } catch (err) {
      console.error(`Error fetching data from ${tableName}:`, err);
      return [];
    }
  },

  /**
   * Get field metadata for UI rendering
   */
  getFieldType(dataType) {
    const typeMap = {
      'integer': 'number',
      'bigint': 'number',
      'numeric': 'number',
      'real': 'number',
      'double precision': 'number',
      'character varying': 'text',
      'text': 'textarea',
      'boolean': 'checkbox',
      'date': 'date',
      'timestamp without time zone': 'datetime-local',
      'timestamp with time zone': 'datetime-local',
      'json': 'json',
      'jsonb': 'json',
      'uuid': 'text'
    };
    
    return typeMap[dataType.toLowerCase()] || 'text';
  },

  /**
   * Generate display name from column name
   */
  getDisplayName(columnName) {
    return columnName
      .split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  },

  /**
   * Determine if a column should be displayed in list view
   */
  isListViewColumn(columnName, dataType) {
    // Hide internal columns
    const hiddenColumns = ['id', 'created_at', 'updated_at', 'deleted_at'];
    if (hiddenColumns.includes(columnName)) return false;
    
    // Hide very long text fields
    if (dataType === 'text' && columnName.includes('description')) return false;
    
    return true;
  },

  /**
   * Get configuration for a specific table (can be customized per table)
   */
  getTableConfig(tableName) {
    const configs = {
      chemicals: {
        displayName: 'Chemicals',
        icon: 'flask',
        primaryDisplay: 'name',
        secondaryDisplay: 'batch_number',
        dateField: 'expiration_date',
        statusField: 'current_quantity',
        searchableFields: ['name', 'batch_number', 'brand', 'location'],
        filterFields: ['safety_class', 'location'],
        sortOptions: [
          { value: 'name', label: 'Name' },
          { value: 'expiration_date', label: 'Expiration Date' },
          { value: 'current_quantity', label: 'Quantity' },
          { value: 'created_at', label: 'Date Added' }
        ]
      },
      equipment: {
        displayName: 'Equipment',
        icon: 'wrench',
        primaryDisplay: 'name',
        secondaryDisplay: 'serial_number',
        dateField: 'last_maintenance',
        statusField: 'status',
        searchableFields: ['name', 'serial_number', 'manufacturer'],
        filterFields: ['status', 'category'],
        sortOptions: [
          { value: 'name', label: 'Name' },
          { value: 'last_maintenance', label: 'Last Maintenance' },
          { value: 'created_at', label: 'Date Added' }
        ]
      },
      // Default config for unknown tables
      default: {
        displayName: tableName,
        icon: 'table',
        searchableFields: [],
        filterFields: [],
        sortOptions: [
          { value: 'created_at', label: 'Date Created' }
        ]
      }
    };
    
    return configs[tableName] || configs.default;
  }
};