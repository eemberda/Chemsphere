import React, { useState, useEffect, useContext, useCallback } from 'react';
import DashboardCard from './DashboardCard';
import { DatabaseContext } from '../contexts/DatabaseContext';
import { supabase } from '../lib/supabase/supabaseClient';
import { checkDatabaseState } from '../services/userService';

const Dashboard = () => {
  const { chemicals, setChemicals, loading: contextLoading } = useContext(DatabaseContext);
  const [dashboardData, setDashboardData] = useState({
    nearExpiration: [],
    lowStock: [],
    expired: [],
    outOfStock: []
  });
  

  
  // Helper function to categorize a chemical
  const getCategoriesForChemical = useCallback((chem) => {
    const categories = new Set();
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const ninetyDaysFromNow = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    // Check if near expiration
    if (chem.expiration_date) {
      const expDate = new Date(chem.expiration_date);
      expDate.setHours(0, 0, 0, 0);
      if (expDate > now && expDate <= ninetyDaysFromNow) {
        categories.add('nearExpiration');
      }
      // Check if expired
      if (expDate < now) {
        categories.add('expired');
      }
    }

    // Check if low stock
    if (chem.current_quantity > 0 && chem.current_quantity <= 5) {
      categories.add('lowStock');
    }

    // Check if out of stock
    if (chem.current_quantity === 0) {
      categories.add('outOfStock');
    }

    return categories;
  }, []);

  // Event-driven subscription - only update dashboard when relevant changes occur
  useEffect(() => {
    console.log('Setting up event-driven subscription for Dashboard...');
    
    const subscription = supabase
      .channel('dashboard-chemicals-realtime')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chemicals'
        },
        (payload) => {
          console.log('Chemicals change detected (Dashboard):', payload.eventType);
          
          // Only process updates that affect dashboard categories
          if (payload.eventType === 'INSERT') {
            const categories = getCategoriesForChemical(payload.new);
            if (categories.size > 0) {
              console.log('📊 Dashboard-relevant INSERT detected');
              setChemicals(prev => [payload.new, ...prev]);
            }
          } else if (payload.eventType === 'UPDATE') {
            const oldCategories = getCategoriesForChemical(payload.old);
            const newCategories = getCategoriesForChemical(payload.new);
            
            // Only update if categories changed (quantity, expiration, etc.)
            if (JSON.stringify(oldCategories) !== JSON.stringify(newCategories)) {
              console.log('📊 Dashboard-relevant UPDATE detected');
              setChemicals(prev =>
                prev.map(chem => chem.id === payload.new.id ? payload.new : chem)
              );
            }
          } else if (payload.eventType === 'DELETE') {
            const categories = getCategoriesForChemical(payload.old);
            if (categories.size > 0) {
              console.log('📊 Dashboard-relevant DELETE detected');
              setChemicals(prev =>
                prev.filter(chem => chem.id !== payload.old.id)
              );
            }
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('✅ Event-driven real-time active for Dashboard');
        } else if (status === 'CHANNEL_ERROR') {
          console.error('❌ Real-time subscription error for Dashboard');
        }
      });

    return () => {
      console.log('Cleaning up event-driven subscription for Dashboard');
      subscription.unsubscribe();
    };
  }, [setChemicals, getCategoriesForChemical]);

  // Recalculate dashboard data only when needed
  const calculateDashboardData = useCallback(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0); // Start of today
    const ninetyDaysFromNow = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    // 🔹 Near Expiration: within 90 days, soonest first
    const nearExpiration = chemicals
      .filter((chem) => {
        if (!chem.expiration_date) return false;
        const expDate = new Date(chem.expiration_date);
        expDate.setHours(0, 0, 0, 0);
        return expDate > now && expDate <= ninetyDaysFromNow;
      })
      .sort((a, b) => new Date(a.expiration_date) - new Date(b.expiration_date));

    // 🔹 Low Stock: ascending by quantity (least stock first)
    const lowStock = chemicals
      .filter((chem) => chem.current_quantity > 0 && chem.current_quantity <= 5)
      .sort((a, b) => a.current_quantity - b.current_quantity);

    // 🔹 Expired: earliest expired first
    const expired = chemicals
      .filter((chem) => {
        if (!chem.expiration_date) return false;
        const expirationDate = new Date(chem.expiration_date);
        expirationDate.setHours(0, 0, 0, 0);
        return expirationDate < now;
      })
      .sort((a, b) => new Date(a.expiration_date) - new Date(b.expiration_date));

    // 🔹 Out of Stock: alphabetical by chemical name
    const outOfStock = chemicals
      .filter((chem) => chem.current_quantity === 0)
      .sort((a, b) => a.name.localeCompare(b.name));

    setDashboardData({
      nearExpiration,
      lowStock,
      expired,
      outOfStock
    });
  }, [chemicals]);

  // Update dashboard data only when chemicals list changes
  useEffect(() => {
    calculateDashboardData();
  }, [calculateDashboardData]);

  if (contextLoading && chemicals.length === 0) {
    return (
      <div className="flex justify-center items-center h-full">
        <p>Loading dashboard...</p>
      </div>
    );
  }

  return (
    <>
      <div className="dashboard-grid">
        {/* Near Expiration Card */}
        <DashboardCard
          title="Near Expiration"
          count={dashboardData.nearExpiration.length}
          items={dashboardData.nearExpiration}
          loading={contextLoading}
          renderItem={(item) => (
            <>
              <span>{item.name}</span>
              <span className="days">
                {Math.ceil((new Date(item.expiration_date) - new Date()) / (1000 * 60 * 60 * 24))} days
              </span>
            </>
          )}
        />

        {/* Low Stock Card */}
        <DashboardCard
          title="Low stock"
          count={dashboardData.lowStock.length}
          items={dashboardData.lowStock}
          loading={contextLoading}
          renderItem={(item) => (
            <>
              <span>{item.name}</span>
              <span className="quantity">{item.current_quantity} left</span>
            </>
          )}
        />

        {/* Expired Card */}
        <DashboardCard
          title="Expired"
          count={dashboardData.expired.length}
          badgeType="warning"
          items={dashboardData.expired}
          loading={contextLoading}
          renderItem={(item) => (
            <>
              <span>{item.name}</span>
              <span className="date">
                {new Date(item.expiration_date).toLocaleDateString()}
              </span>
            </>
          )}
        />

        {/* Out of Stock Card */}
        <DashboardCard
          title="Out of stock"
          count={dashboardData.outOfStock.length}
          badgeType="danger"
          items={dashboardData.outOfStock}
          loading={contextLoading}
          renderItem={(item) => (
            <span>{item.name}</span>
          )}
        />
      </div>
      
      {/* DEBUG BUTTON - Remove after fixing */}
      <button
        onClick={() => {
          console.log('🔍 Triggering database diagnostic...');
          checkDatabaseState();
        }}
        style={{
          padding: '10px 20px',
          marginTop: '20px',
          backgroundColor: '#ff9800',
          color: 'white',
          border: 'none',
          borderRadius: '4px',
          cursor: 'pointer',
          fontSize: '12px'
        }}
      >
        🔍 Check Database State (see console)
      </button>
    </>
  );
};

export default Dashboard;