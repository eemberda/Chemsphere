import React, { useState, useEffect, useContext } from 'react';
import DashboardCard from './DashboardCard';
import ActionButtons from './ActionButtons';
import { DatabaseContext } from '../contexts/DatabaseContext';
import { supabase } from '../lib/supabase/supabaseClient';

const Dashboard = ({ userRole, refreshData }) => {
  const { chemicals, equipment, setChemicals, setEquipment, addAuditLog, loading: contextLoading } = useContext(DatabaseContext);
  const [dashboardData, setDashboardData] = useState({
    nearExpiration: [],
    lowStock: [],
    expired: [],
    outOfStock: []
  });

  // Set up real-time subscription for chemicals (for dashboard updates)
  useEffect(() => {
    console.log('Setting up real-time subscription for Dashboard...');
    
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
          
          // Update the chemicals state from context
          if (payload.eventType === 'INSERT') {
            setChemicals(prev => [payload.new, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            setChemicals(prev =>
              prev.map(chem => chem.id === payload.new.id ? payload.new : chem)
            );
          } else if (payload.eventType === 'DELETE') {
            setChemicals(prev =>
              prev.filter(chem => chem.id !== payload.old.id)
            );
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('✅ Real-time active for Dashboard');
        } else if (status === 'CHANNEL_ERROR') {
          console.error('❌ Real-time subscription error for Dashboard');
        }
      });

    return () => {
      console.log('Cleaning up real-time subscription for Dashboard');
      subscription.unsubscribe();
    };
  }, [setChemicals]);

  // Recalculate dashboard data whenever chemicals change
  useEffect(() => {
    calculateDashboardData();
  }, [chemicals]);

  const calculateDashboardData = () => {
    const now = new Date();
    now.setHours(0, 0, 0, 0); // Start of today
    const ninetyDaysFromNow = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    // 🔹 Near Expiration: within 90 days, soonest first
    const nearExpiration = chemicals
      .filter(chem => {
        if (!chem.expiration_date) return false;
        const expDate = new Date(chem.expiration_date);
        expDate.setHours(0, 0, 0, 0);
        return expDate > now && expDate <= ninetyDaysFromNow;
      })
      .sort((a, b) => new Date(a.expiration_date) - new Date(b.expiration_date));

    // 🔹 Low Stock: ascending by quantity (least stock first)
    const lowStock = chemicals
      .filter(chem => chem.current_quantity > 0 && chem.current_quantity <= 5)
      .sort((a, b) => a.current_quantity - b.current_quantity);

    // 🔹 Expired: earliest expired first
    const expired = chemicals
      .filter(chem => {
        if (!chem.expiration_date) return false;
        const expirationDate = new Date(chem.expiration_date);
        expirationDate.setHours(0, 0, 0, 0);
        return expirationDate < now;
      })
      .sort((a, b) => new Date(a.expiration_date) - new Date(b.expiration_date));

    // 🔹 Out of Stock: alphabetical by chemical name
    const outOfStock = chemicals
      .filter(chem => chem.current_quantity === 0)
      .sort((a, b) => a.name.localeCompare(b.name));

    setDashboardData({
      nearExpiration,
      lowStock,
      expired,
      outOfStock
    });
  };

  const handleAddChemical = (newChemical) => {
    // Real-time subscription will automatically update the list
    // No need to manually update state
    if (refreshData) {
      refreshData();
    }
  };

  const handleAddEquipment = (newEquipment) => {
    // Real-time subscription will automatically update the list
    // No need to manually update state
    if (refreshData) {
      refreshData();
    }
  };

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
    </>
  );
};

export default Dashboard;