export type Measurement = {
  id: string
  measured_on: string
  weight_kg: number | null
  height_cm: number | null
  chest_cm: number | null
  waist_cm: number | null
  hip_cm: number | null
  arm_cm: number | null
  thigh_cm: number | null
  notes: string | null
  recorded_by: string
}
export const MEASUREMENT_COLUMNS = 'id, measured_on, weight_kg, height_cm, chest_cm, waist_cm, hip_cm, arm_cm, thigh_cm, notes, recorded_by'
