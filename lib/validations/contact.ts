import { z } from 'zod'

/** Largos máximos de cada campo. ContactForm usa los mismos como `maxLength` de los inputs. */
export const CONTACT_MAX = {
  name: 120,
  empresa: 160,
  email: 254,
  phone: 40,
  servicio: 80,
  ubicacion: 200,
  message: 5000,
} as const

const opcional = (max: number, campo: string) => z.string().max(max, `${campo}: máximo ${max} caracteres`).optional()

export const contactSchema = z.object({
  name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres').max(CONTACT_MAX.name, `Nombre: máximo ${CONTACT_MAX.name} caracteres`),
  empresa: opcional(CONTACT_MAX.empresa, 'Empresa'),
  email: z.string().max(CONTACT_MAX.email, 'Email demasiado largo').email('Email inválido'),
  phone: opcional(CONTACT_MAX.phone, 'Teléfono'),
  servicio: opcional(CONTACT_MAX.servicio, 'Servicio'),
  ubicacion: opcional(CONTACT_MAX.ubicacion, 'Ubicación'),
  message: z.string().min(10, 'El mensaje debe tener al menos 10 caracteres').max(CONTACT_MAX.message, `Mensaje: máximo ${CONTACT_MAX.message} caracteres`),
})

export type ContactFormData = z.infer<typeof contactSchema>
