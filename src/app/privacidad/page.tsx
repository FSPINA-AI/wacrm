import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Política de privacidad / Privacy policy' }

const MAIL = 'hola@franciscospina.com'
const mail = <a className="underline" href={`mailto:${MAIL}`}>{MAIL}</a>
const H2 = ({ id, children }: { id?: string; children: React.ReactNode }) => (
  <h2 id={id} className="pt-4 text-lg font-semibold">{children}</h2>
)

/** Public page: Meta's app review and the app's settings link to it. */
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-3 px-5 py-10 text-sm leading-relaxed">
      <h1 className="text-2xl font-bold">Política de privacidad</h1>
      <p className="text-muted-foreground">CRM de Francisco Spina · Última actualización: 1 de enero de 2027 · <a className="underline" href="#english">English below</a></p>

      <H2>Quién es responsable</H2>
      <p>Francisco Spina, Córdoba, Argentina. Contacto: {mail}.</p>
      <H2>Qué hace esta aplicación</H2>
      <p>Es un CRM: permite responder conversaciones de WhatsApp, organizar contactos y oportunidades de venta, agendar tareas y usar plantillas de mensajes aprobadas por WhatsApp.</p>
      <H2>Qué datos guarda</H2>
      <ul className="list-disc space-y-1 pl-5">
        <li>De quien usa el CRM: nombre, correo y los identificadores y permisos de la cuenta de WhatsApp Business que conecta.</li>
        <li>De sus contactos: nombre, teléfono, mensajes y archivos de WhatsApp, notas, tareas, datos que informan para una cotización y grabaciones de llamadas, si se hacen.</li>
      </ul>
      <H2>Para qué se usan</H2>
      <p>Solo para atender esas conversaciones y dar seguimiento a la consulta o contratación. No se venden ni se usan para publicidad de terceros.</p>
      <H2>Con quién se comparten</H2>
      <p>Con los proveedores necesarios para que funcione: Meta (envío y recepción de mensajes), Supabase (base de datos y archivos), Hostinger (servidor) y Groq (corrección ortográfica, solo del texto que el usuario decide corregir antes de enviarlo). Estos proveedores pueden procesar datos fuera de la Argentina.</p>
      <H2>Cómo se protegen y cuánto se guardan</H2>
      <p>La conexión es cifrada, las claves de acceso a WhatsApp se guardan cifradas y cada cuenta ve solo sus propios datos. Se conservan mientras dure la relación comercial o hasta que se pida eliminarlos.</p>
      <H2 id="eliminar-datos">Cómo pedir que se eliminen tus datos</H2>
      <p>Escribí a {mail} con el asunto «Eliminar mis datos» y el teléfono o correo que usaste. Se eliminan dentro de los 5 días hábiles, salvo lo que la ley obligue a conservar. De la misma forma podés pedir ver o corregir tus datos.</p>
      <p>Quien conectó su cuenta de WhatsApp Business también puede quitar el acceso desde la configuración del negocio en Meta, en «Aplicaciones conectadas».</p>
      <p>La Agencia de Acceso a la Información Pública es el organismo que controla la Ley 25.326 de Protección de Datos Personales y recibe los reclamos.</p>

      <h1 id="english" lang="en" className="border-t border-border pt-8 text-2xl font-bold">Privacy policy</h1>
      <div lang="en" className="space-y-3">
        <p>This CRM is operated by Francisco Spina, Córdoba, Argentina ({mail}). It lets a business answer WhatsApp conversations, organize contacts and sales opportunities, schedule tasks and use approved message templates.</p>
        <p><strong>Data we store.</strong> From CRM users: name, email, and the identifiers and permissions of the WhatsApp Business account they connect. From their contacts: name, phone number, WhatsApp messages and files, notes, tasks, details given for a quote, and call recordings, if any.</p>
        <p><strong>Use.</strong> Only to handle those conversations and follow up on the enquiry or purchase. Data is not sold or used for third-party advertising.</p>
        <p><strong>Sharing.</strong> Only with the providers that run the service: Meta (messaging), Supabase (database and files), Hostinger (server) and Groq (proofreading, only of the text a user chooses to correct before sending). They may process data outside Argentina.</p>
        <p><strong>Security and retention.</strong> Connections are encrypted, WhatsApp access tokens are stored encrypted, and each account only sees its own data. Data is kept during the business relationship or until deletion is requested.</p>
        <p id="data-deletion"><strong>Data deletion.</strong> Email {mail} with the subject “Delete my data” and the phone number or email you used. Data is deleted within 5 business days, except what the law requires us to keep. You can ask to see or correct your data the same way. Businesses can also remove access in Meta Business Settings, under “Connected apps”.</p>
      </div>
    </main>
  )
}
