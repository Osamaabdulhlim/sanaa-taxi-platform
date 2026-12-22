import type { GeoPoint, TripLocation } from '../types';

export interface SanaaLandmark {
  id: string;
  name: string;
  address: string;
  landmark: string;
  zone: string;
  point: GeoPoint;
}

/**
 * قائمة معالم وشوارع صنعاء الرئيسية الثابتة بإحداثياتها التقريبية الدقيقة.
 * تُستخدم في تطبيق السائق والراكب وخرائط المحاكاة.
 */
export const SANAA_LANDMARKS: SanaaLandmark[] = [
  {
    id: 'bab-al-yemen',
    name: 'باب اليمن',
    address: 'باب اليمن، صنعاء القديمة',
    landmark: 'البوابة التاريخية والسوق القديم',
    zone: 'صنعاء القديمة',
    point: { lat: 15.3519, lng: 44.2156 },
  },
  {
    id: 'tahrir',
    name: 'ميدان التحرير',
    address: 'ميدان التحرير، صنعاء',
    landmark: 'بريد التحرير المركزي',
    zone: 'وسط المدينة',
    point: { lat: 15.3547, lng: 44.2067 },
  },
  {
    id: 'hadda',
    name: 'شارع حدة',
    address: 'شارع حدة، صنعاء',
    landmark: 'جولة صفر',
    zone: 'حدة',
    point: { lat: 15.3249, lng: 44.1966 },
  },
  {
    id: 'misbahi',
    name: 'جولة المصباحي',
    address: 'جولة المصباحي، صنعاء',
    landmark: 'تقاطع حدة - الستين',
    zone: 'حدة',
    point: { lat: 15.3312, lng: 44.1995 },
  },
  {
    id: 'university',
    name: 'شارع الجامعة',
    address: 'شارع الجامعة، صنعاء',
    landmark: 'بوابة جامعة صنعاء القديمة',
    zone: 'معين',
    point: { lat: 15.3694, lng: 44.191 },
  },
  {
    id: 'zubairi',
    name: 'شارع الزبيري',
    address: 'شارع الزبيري، صنعاء',
    landmark: 'جولة كنتاكي',
    zone: 'التحرير',
    point: { lat: 15.3465, lng: 44.2028 },
  },
  {
    id: 'asr',
    name: 'جولة عصر',
    address: 'جولة عصر، صنعاء',
    landmark: 'تقاطع عصر والستين',
    zone: 'معين',
    point: { lat: 15.349, lng: 44.165 },
  },
  {
    id: 'sabeen',
    name: 'ميدان السبعين',
    address: 'ميدان السبعين، صنعاء',
    landmark: 'حديقة السبعين وجامع الصالح',
    zone: 'السبعين',
    point: { lat: 15.3176, lng: 44.2046 },
  },
  {
    id: 'soufan',
    name: 'صوفان',
    address: 'حي صوفان، صنعاء',
    landmark: 'تقاطع صوفان - الحصبة',
    zone: 'الثورة',
    point: { lat: 15.3895, lng: 44.2082 },
  },
  {
    id: 'dar-salm',
    name: 'دار سلم',
    address: 'دار سلم، جنوب صنعاء',
    landmark: 'مدخل دار سلم الرئيسي',
    zone: 'السبعين',
    point: { lat: 15.2768, lng: 44.2215 },
  },
  {
    id: 'shamlan',
    name: 'شملان',
    address: 'منطقة شملان، شمال غرب صنعاء',
    landmark: 'جولة شملان',
    zone: 'معين',
    point: { lat: 15.4008, lng: 44.1425 },
  },
  {
    id: 'airport',
    name: 'مطار صنعاء الدولي',
    address: 'طريق المطار، شمال صنعاء',
    landmark: 'صالة المغادرة والوصول',
    zone: 'بني الحارث',
    point: { lat: 15.4763, lng: 44.2197 },
  },
  {
    id: 'sixty-west',
    name: 'شارع الستين الغربي',
    address: 'شارع الستين الغربي، صنعاء',
    landmark: 'جولة عمران',
    zone: 'معين',
    point: { lat: 15.3522, lng: 44.1731 },
  },
  {
    id: 'asbahi',
    name: 'حي الأصبحي',
    address: 'حي الأصبحي، صنعاء',
    landmark: 'شارع المقالح',
    zone: 'السبعين',
    point: { lat: 15.3088, lng: 44.2102 },
  },
];

export const SANAA_LANDMARKS_BY_ID: Record<string, SanaaLandmark> =
  Object.fromEntries(SANAA_LANDMARKS.map((item) => [item.id, item]));

export function toTripLocation(landmark: SanaaLandmark): TripLocation {
  return {
    address: landmark.address,
    landmark: landmark.landmark,
    point: { ...landmark.point },
  };
}
