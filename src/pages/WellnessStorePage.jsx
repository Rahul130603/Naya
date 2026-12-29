import React from 'react';
import MedicinesSection from '../components/MedicinesSection';

export default function WellnessStorePage({ onOpenLogin, onOrderMedicine, storeOrders, onOpenTracking, user }) {
  return (
    <div className="pt-4">
      <MedicinesSection onOpenLogin={onOpenLogin}
        onOrderMedicine={onOrderMedicine} 
        storeOrders={storeOrders}
        onOpenTracking={onOpenTracking}
        user={user}
      />
    </div>
  );
}
