export interface Vehicle {
  id: string;
  registrationNumber: string;
  vehicleType: 'car' | 'scooter';
  manufacturer: string;
  model: string;
  dualControl: boolean;
  condition: string;
  status: 'available' | 'in_use' | 'under_maintenance' | 'breakdown' | 'inactive';
  insuranceProvider: string | null;
  insurancePolicyNo: string | null;
  insuranceExpiry: string | null;
  nextServiceDate: string | null;
  odometerKm: number;
  notes: string | null;
}

export interface FleetStats {
  total: number;
  cars: number;
  scooters: number;
  available: number;
  inUse: number;
  underMaintenance: number;
  breakdown: number;
  inactive: number;
}

export interface VehicleDetail extends Vehicle {
  bookings: Array<{
    id: string;
    learnerId: string;
    kind: string;
    start: string;
    end: string;
    status: string;
    instructorId: string;
    pickup?: string;
  }>;
  counts: {
    documents: number;
    maintenance: number;
    fuelTotalPaise: number;
    breakdowns: number;
    fines: number;
  };
}
