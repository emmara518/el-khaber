import Link from 'next/link';

import type { Metadata } from 'next';

import { LegalPage } from '@/components/legal-page';
import { OwnerValue } from '@/components/owner-value';
import { legalRobots, ownerFacts } from '@/content/legal';

export const metadata: Metadata = {
  title: 'الدعم والتواصل',
  description:
    'قناة الدعم والتواصل في الخبير: طلبات الخصوصية، وحذف الحساب، والإبلاغ عن محتوى أو إساءة استخدام، والمشكلات التقنية.',
  robots: legalRobots,
};

const SUPPORT_EMAIL = ownerFacts.supportEmail.value;

export default function SupportPage() {
  return (
    <LegalPage
      current="support"
      title="الدعم والتواصل"
      intro="هذه الصفحة تجمع قنوات التواصل والخطوات اللازمة لطلبات الخصوصية والحساب والإبلاغ عن المشكلات. استخدم القناة الرسمية أدناه، ولا تشارك كلمة المرور أو رموز التحقق مع أي شخص."
    >
      <section className="support-contact-card" aria-labelledby="support-contact-title">
        <div>
          <h2 id="support-contact-title">القناة الرسمية</h2>
          <p>
            البريد الإلكتروني للدعم:{' '}
            {SUPPORT_EMAIL ? (
              <a
                className="support-email"
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('طلب دعم — الخبير')}`}
              >
                {SUPPORT_EMAIL}
              </a>
            ) : (
              <OwnerValue fact={ownerFacts.supportEmail} short />
            )}
          </p>
          <p>
            الجهة: <OwnerValue fact={ownerFacts.entityName} short /> — الاختصاص:{' '}
            <OwnerValue fact={ownerFacts.jurisdiction} short />.
          </p>
        </div>
        {SUPPORT_EMAIL ? null : (
          <div className="support-contact-note">
            <strong>قبل الإطلاق</strong>
            <p>
              قناة البريد أعلاه لم يعتمدها المالك بعد. لا تُعدّ الصفحة قناة دعم عاملة
              حتى يُستكمل العنوان ويُختبر استقبال الرسائل.
            </p>
          </div>
        )}
      </section>

      <section id="privacy-request">
        <h2>1. طلبات الخصوصية</h2>
        <p>
          إذا أردت الوصول إلى بياناتك أو الحصول على نسخة منها أو تصحيحها أو حذفها أو
          الاعتراض على معالجة معينة، أرسل طلبًا إلى قناة الدعم بعنوان واضح مثل «طلب
          خصوصية».
        </p>
        <ol>
          <li>اذكر نوع الطلب والبيانات أو الحساب المعني.</li>
          <li>أرسل من البريد الإلكتروني أو رقم الهاتف المسجل في الحساب.</li>
          <li>
            قد نطلب تحققًا إضافيًا من الملكية قبل التنفيذ، خصوصًا للطلبات الحساسة.
          </li>
          <li>
            سنراجع الطلب ونوضح ما يمكن تنفيذه، وأي استثناءات نظامية قد تنطبق.
          </li>
        </ol>
        <p>
          لا ترسل كلمة المرور أو رمز التحقق أو صورة بطاقة دفع. وإذا لم تكن متأكدًا من
          البيانات المطلوبة، اشرح حالتك وسنساعدك في تحديد الطلب المناسب.
        </p>
      </section>

      <section id="delete-account">
        <h2>2. حذف الحساب</h2>
        <p>
          لا توجد حاليًا أداة حذف ذاتي داخل التطبيق. لطلب حذف الحساب، أرسل رسالة إلى
          قناة الدعم بعنوان «طلب حذف حساب» من وسيلة التواصل المسجلة، واذكر الدور
          المرتبط بالحساب: عميل أو فني أو تاجر.
        </p>
        <ul>
          <li>سنتحقق من ملكية الحساب قبل الحذف.</li>
          <li>
            قد نتواصل معك بشأن طلبات نشطة أو نزاعات قائمة قبل التنفيذ، حمايةً لحقوقك
            وحقوق الأطراف الأخرى.
          </li>
          <li>
            قد نحتفظ ببعض السجلات بعد الحذف إذا أوجب القانون ذلك أو لحماية حقوق
            الأطراف أو منع إساءة الاستخدام، مع تقييد الوصول إليها.
          </li>
          <li>
            يؤدي الحذف إلى فقدان الوصول إلى بيانات الحساب والطلبات والمحادثات المرتبطة
            به. راجع <Link href="/privacy#account-deletion">سياسة الخصوصية</Link> قبل
            إرسال الطلب.
          </li>
        </ul>
      </section>

      <section id="report">
        <h2>3. الإبلاغ عن محتوى أو إساءة استخدام</h2>
        <p>
          إذا واجهت مراجعة مضللة أو محتوى مسيئًا أو محاولة احتيال أو انتحال هوية، أرسل
          بلاغًا يتضمن رابط المحتوى أو رقم الطلب أو المحادثة، ووصفًا موجزًا لما حدث.
          لا تشارك بيانات شخصية لأطراف أخرى أكثر من اللازم.
        </p>
        <p>
          نراجع البلاغات وفق طبيعتها وأثرها، وقد نطلب معلومات إضافية. لا نضمن نتيجة
          محددة لكل بلاغ، لكننا نتعامل مع البلاغات ذات الصلة بجدية.
        </p>
      </section>

      <section id="technical">
        <h2>4. المشكلات التقنية</h2>
        <p>عند الإبلاغ عن مشكلة تقنية، ساعدنا في تحديدها بإرسال:</p>
        <ul>
          <li>وصف مختصر لما كنت تحاول فعله وما ظهر لك.</li>
          <li>نوع الجهاز ونظام التشغيل، وإصدار التطبيق إن كان معروفًا.</li>
          <li>لقطة شاشة أو رسالة الخطأ، بعد إخفاء أي بيانات حساسة.</li>
          <li>وقت حدوث المشكلة تقريبًا.</li>
        </ul>
      </section>

      <section>
        <h2>5. ما لا نطلبه منك</h2>
        <div className="legal-callout">
          <p>
            لا يطلب منك فريق الخبير كلمة المرور أو رمز التحقق أو بيانات بطاقة الدفع أو
            صورة وثيقة هوية كاملة عبر البريد العادي. وإذا وصلك طلب بهذه البيانات من
            جهة تنتحل صفة المنصة، فلا تستجب وأبلغنا عبر القناة الرسمية.
          </p>
        </div>
        <p>
          قد تتطلب بعض إجراءات التوثيق مستندات محددة عبر مسار مخصص داخل التطبيق أو
          الإدارة. اتبع التعليمات الرسمية فقط، ولا ترسل مستندات إلى عنوان غير موثق.
        </p>
      </section>

      <section>
        <h2>6. معلومات الجهة المشغّلة</h2>
        <dl className="legal-facts">
          <div>
            <dt>الاسم</dt>
            <dd>
              <OwnerValue fact={ownerFacts.entityName} short />
            </dd>
          </div>
          <div>
            <dt>البريد الإلكتروني</dt>
            <dd>
              <OwnerValue fact={ownerFacts.supportEmail} short />
            </dd>
          </div>
          <div>
            <dt>العنوان المسجّل</dt>
            <dd>
              <OwnerValue fact={ownerFacts.postalAddress} short />
            </dd>
          </div>
          <div>
            <dt>الاختصاص القضائي</dt>
            <dd>
              <OwnerValue fact={ownerFacts.jurisdiction} short />
            </dd>
          </div>
          <div>
            <dt>السجل التجاري</dt>
            <dd>
              <OwnerValue fact={ownerFacts.commercialRegistration} short />
            </dd>
          </div>
        </dl>
      </section>
    </LegalPage>
  );
}
