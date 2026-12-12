import { useState } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { cn } from '@/lib/utils'

const interestOptions = ['Food', 'Temples', 'Beaches', 'Hiking', 'Nightlife', 'Museums', 'Shopping', 'Wellness']

function Field({ label, id, ...props }) {
  return (
    <label htmlFor={id} className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <input
        id={id}
        {...props}
        className="h-11 rounded-xl border bg-background px-3.5 outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/30"
      />
    </label>
  )
}

export function SettingsForm() {
  const { user } = useAuth()
  const [interests, setInterests] = useState(['Food', 'Temples'])
  const [saved, setSaved] = useState(false)

  return (
    <form
      className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-6 md:px-8"
      onSubmit={(e) => {
        e.preventDefault()
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      }}
    >
      <div>
        <h1 className="font-serif text-4xl">Settings</h1>
        <p className="mt-1 text-muted-foreground">Personalise how Yatra plans for you.</p>
      </div>
      <section className="grid gap-4 rounded-3xl border bg-card p-5 shadow-soft sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Profile</h2>
        <Field id="name" label="Full name" defaultValue={user?.name || 'Travel Enthusiast'} autoComplete="name" />
        <Field id="email" label="Email" type="email" defaultValue={user?.email || 'user@yatra.ai'} autoComplete="email" />
        <Field id="city" label="Home city" defaultValue="New Delhi" />
        <Field id="passport" label="Passport nationality" defaultValue="India" />
      </section>
      <section className="rounded-3xl border bg-card p-5 shadow-soft">
        <h2 className="font-semibold">Travel interests</h2>
        <p className="mt-1 text-sm text-muted-foreground">Yatra uses these to tailor recommendations.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {interestOptions.map((i) => {
            const on = interests.includes(i)
            return (
              <button
                key={i}
                type="button"
                aria-pressed={on}
                onClick={() => setInterests(on ? interests.filter((x) => x !== i) : [...interests, i])}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors',
                  on ? 'border-primary bg-accent text-accent-foreground' : 'hover:bg-secondary',
                )}
              >
                {on && <Check className="size-3.5" aria-hidden="true" />}
                {i}
              </button>
            )
          })}
        </div>
      </section>
      <div className="flex justify-end">
        <Button type="submit" size="lg" className="rounded-full px-5">
          {saved ? 'Saved' : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}
