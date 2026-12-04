/**
 * Mock `TechnicianDataSource` (Batch C).
 *
 * Identities extend the Home fixture (tech-1..tech-4 keep their
 * names, ratings, review counts, and specialties) with the fields
 * discovery needs: verification, experience, services, areas,
 * availability, about, and reviews. No earnings, no response rates,
 * no prices — the spec supports none of those.
 */

import type { Technician } from './technician-types';
import type { TechnicianListQuery } from './technician-types';

const TECHNICIANS_FIXTURE: ReadonlyArray<Technician> = [
  {
    id: 'tech-1',
    nameAr: 'محمد عبد الله',
    initialsAr: 'م',
    verified: true,
    rating: 4.8,
    reviewCount: 127,
    experienceAr: 'خبرة ٨ سنوات',
    specialtiesAr: ['غسالات أوتوماتيك'],
    appliances: ['washing_machine'],
    servicesAr: ['إصلاح الغسالات', 'تنظيف الفلاتر', 'فحص التسرب'],
    areasAr: ['مدينة نصر', 'المعادي'],
    aboutAr: 'فني متخصص في الغسالات الأوتوماتيكية، أهتم بالفحص الدقيق والشرح الواضح قبل أي إصلاح.',
    avatarUrl: null,
    available: true,
    availabilityLabelAr: 'متاح اليوم',
    reviews: [
      {
        id: 'tech-1-r1',
        authorAr: 'أبو كريم',
        rating: 5,
        textAr: 'شغل نظيف والتزام بالموعد، أنصح به.',
        dateAr: 'قبل أسبوع',
      },
      {
        id: 'tech-1-r2',
        authorAr: 'أم سارة',
        rating: 4.5,
        textAr: 'فحص دقيق وشرح واضح للمشكلة قبل الإصلاح.',
        dateAr: 'قبل شهر',
      },
    ],
  },
  {
    id: 'tech-2',
    nameAr: 'سامي محمود',
    initialsAr: 'س',
    verified: true,
    rating: 4.9,
    reviewCount: 213,
    experienceAr: 'خبرة ١٢ سنة',
    specialtiesAr: ['تبريد وتكييف'],
    appliances: ['air_conditioner'],
    servicesAr: ['صيانة المكيفات', 'تنظيف الفلاتر', 'فحص غاز التبريد'],
    areasAr: ['مصر الجديدة', 'المعادي'],
    aboutAr: 'متخصص تبريد وتكييف بخبرة طويلة في المكيفات المنزلية وصيانتها الدورية.',
    avatarUrl: null,
    available: true,
    availabilityLabelAr: 'متاح اليوم',
    reviews: [
      {
        id: 'tech-2-r1',
        authorAr: 'أبو يوسف',
        rating: 5,
        textAr: 'ممتاز، حل مشكلة التبريد من أول زيارة.',
        dateAr: 'قبل ٣ أيام',
      },
      {
        id: 'tech-2-r2',
        authorAr: 'نورة',
        rating: 5,
        textAr: 'محترم ودقيق في المواعيد.',
        dateAr: 'قبل أسبوعين',
      },
    ],
  },
  {
    id: 'tech-3',
    nameAr: 'أحمد الجمال',
    initialsAr: 'أ',
    verified: true,
    rating: 4.9,
    reviewCount: 198,
    experienceAr: 'خبرة ٦ سنوات',
    specialtiesAr: ['غسالات أوتوماتيك', 'ثلاجات وفريزرات'],
    appliances: ['washing_machine', 'refrigerator'],
    servicesAr: ['إصلاح الغسالات', 'فحص تبريد الثلاجات', 'تنظيف الفلاتر'],
    areasAr: ['مدينة نصر'],
    aboutAr: 'أعمل على الغسالات والثلاجات مع ضمان توضيح كل خطوة قبل تنفيذها.',
    avatarUrl: null,
    available: false,
    availabilityLabelAr: 'مشغول حاليًا',
    reviews: [
      {
        id: 'tech-3-r1',
        authorAr: 'أبو مروان',
        rating: 5,
        textAr: 'فني أمين وشغله مرتب.',
        dateAr: 'قبل شهر',
      },
    ],
  },
  {
    id: 'tech-4',
    nameAr: 'كريم فؤاد',
    initialsAr: 'ف',
    verified: false,
    rating: 4.9,
    reviewCount: 156,
    experienceAr: 'خبرة ٥ سنوات',
    specialtiesAr: ['تبريد وتكييف'],
    appliances: ['air_conditioner'],
    servicesAr: ['صيانة المكيفات', 'تعبئة الفريون', 'تنظيف الوحدات'],
    areasAr: ['حلوان'],
    aboutAr: 'فني تكييف، حسابي جديد في المنصة وتقييماتي من عملاء سابقين.',
    avatarUrl: null,
    available: true,
    availabilityLabelAr: 'متاح اليوم',
    reviews: [],
  },
  {
    id: 'tech-5',
    nameAr: 'خالد المهدي',
    initialsAr: 'خ',
    verified: true,
    rating: 4.6,
    reviewCount: 84,
    experienceAr: 'خبرة ٤ سنوات',
    specialtiesAr: ['ثلاجات وفريزرات'],
    appliances: ['refrigerator'],
    servicesAr: ['فحص تبريد الثلاجات', 'تنظيف ملفات التهوية', 'فحص جوان الباب'],
    areasAr: ['المعادي', 'مصر الجديدة'],
    aboutAr: 'متخصص ثلاجات وفريزرات، أركز على التشخيص الصحيح قبل تغيير أي قطعة.',
    avatarUrl: null,
    available: true,
    availabilityLabelAr: 'متاح غدًا',
    reviews: [
      {
        id: 'tech-5-r1',
        authorAr: 'أم ليان',
        rating: 4.5,
        textAr: 'حل مشكلة التبريد بسعر عادل.',
        dateAr: 'قبل أسبوعين',
      },
    ],
  },
  {
    id: 'tech-6',
    nameAr: 'سعد الشريف',
    initialsAr: 'س',
    verified: true,
    rating: 4.5,
    reviewCount: 41,
    experienceAr: 'خبرة ٣ سنوات',
    specialtiesAr: ['ثلاجات وفريزرات', 'تبريد وتكييف'],
    appliances: ['refrigerator', 'air_conditioner'],
    servicesAr: ['فحص تبريد الثلاجات', 'صيانة المكيفات'],
    areasAr: ['الإسكندرية – سموحة'],
    aboutAr: 'أخدم عملاء الإسكندرية في الثلاجات والمكيفات مع التزام كامل بالمواعيد.',
    avatarUrl: null,
    available: true,
    availabilityLabelAr: 'متاح اليوم',
    reviews: [
      {
        id: 'tech-6-r1',
        authorAr: 'أبو جود',
        rating: 4.5,
        textAr: 'تعامل راقٍ وشغل جيد.',
        dateAr: 'قبل شهر',
      },
    ],
  },
];

export interface TechnicianDataSource {
  getTechnicians(input: {
    role: 'customer';
    /** WP-4: server-side availability filter ('available' only). */
    availability?: 'available';
    /** WP-Discovery: remaining filters are server-side; the mock honors availability only. */
    filters?: TechnicianListQuery;
  }): Promise<ReadonlyArray<Technician>>;
}

export class MockTechnicianDataSource implements TechnicianDataSource {
  async getTechnicians(input: {
    role: 'customer';
    availability?: 'available';
    filters?: TechnicianListQuery;
  }): Promise<ReadonlyArray<Technician>> {
    const all = JSON.parse(JSON.stringify(TECHNICIANS_FIXTURE)) as ReadonlyArray<Technician>;
    if (input.availability === 'available') {
      return all.filter((t) => t.available);
    }
    return all;
  }
}
