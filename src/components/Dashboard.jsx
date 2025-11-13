import React, { useState, useEffect, useContext, useCallback } from 'react';
import DashboardCard from './DashboardCard';
import { DatabaseContext } from '../contexts/DatabaseContext';
import { checkDatabaseState } from '../services/userService';

const Dashboard = () => {
  const { chemicals, loading: contextLoading } = useContext(DatabaseContext);
  const [dashboardData, setDashboardData] = useState({
    nearExpiration: [],
    lowStock: [],
    expired: [],
    outOfStock: []
  });
  
  
  // Recalculate dashboard data only when chemicals data changes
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