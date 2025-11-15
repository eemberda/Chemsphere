import { supabase } from '../lib/supabase/supabaseClient';

export const auditService = {
  async getAll() {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('timestamp', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  async create(log) {
    try {
      console.log('🔄 [auditService.create] Creating audit log:', log);

      // Get current user session
      const { data: { user } } = await supabase.auth.getUser();
      const { data: userProfile } = await supabase
        .from('users')
        .select('username, role')
        .eq('id', user?.id)
        .single();

      // Correct schema: user_id, action, target, metadata, created_at
      const auditData = {
        user_id: user?.id || null,
        action: log.action || 'UPDATE', // INSERT, UPDATE, DELETE, etc.
        target: log.target || 'system', // chemical, equipment, user, etc.
        metadata: {
          ...(log.metadata || {}),
          user_name: userProfile?.username || log.user_name || 'System',
          user_role: userProfile?.role || log.user_role || 'user',
          item_name: log.item_name || log.target,
          quick_details: log.quick_details || '',
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      };

      console.log('📋 [auditService.create] Inserting audit log:', auditData);

      const { data, error } = await supabase
        .from('audit_logs')
        .insert([auditData])
        .select()
        .single();
      
      if (error) {
        console.error('❌ [auditService.create] Audit log insertion error:', error);
        // Log the error but don't break the application
        return null;
      }

      console.log('✅ [auditService.create] Audit log created successfully');
      return data;
    } catch (error) {
      console.error('❌ [auditService.create] Error:', error);
      // Don't throw error to prevent breaking user operations
      return null;
    }
  },

  async getByDateRange(startDate, endDate) {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .gte('timestamp', startDate)
      .lte('timestamp', endDate)
      .order('timestamp', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  async getByUser(userName) {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('user_name', userName)
      .order('timestamp', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  async getByAction(action) {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('action', action)
      .order('timestamp', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  async getByType(type) {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('type', type)
      .order('timestamp', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  // Export audit logs to CSV
  async exportToCSV() {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('timestamp', { ascending: false });
    
    if (error) throw error;
    return data;
  }
};