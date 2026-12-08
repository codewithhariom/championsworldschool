import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';

import { Router } from '@angular/router';
import { SocialLinks, socialPlatforms } from './social-links';

type Module = 'students' | 'employees' | 'profile' | 'inquiries';
type SchoolRecord = Record<string, string>;
type Field = { key: string; label: string; required?: boolean; type?: string; multiline?: boolean };

const modules: { id: Module; label: string; singular: string; fields: Field[] }[] = [
  {
    id: 'students', label: 'Students', singular: 'student', fields: [
      { key: 'name', label: 'Full name', required: true },
      { key: 'studentNumber', label: 'Student number', required: true },
      { key: 'grade', label: 'Grade / Year group', required: true },
      { key: 'section', label: 'Section' },
    ],
  },
  {
    id: 'employees', label: 'Employees & faculty', singular: 'employee', fields: [
      { key: 'name', label: 'Full name', required: true },
      { key: 'employeeNumber', label: 'Employee number', required: true },
      { key: 'role', label: 'Job title', required: true },
      { key: 'department', label: 'Department' },
      { key: 'email', label: 'Work email', type: 'email' },
    ],
  },
  {
    id: 'profile', label: 'School profile', singular: 'school profile', fields: [
      { key: 'name', label: 'School name', required: true },
      { key: 'principal', label: 'Principal' },
      { key: 'email', label: 'School email', type: 'email' },
      { key: 'phone', label: 'Phone', type: 'tel' },
      { key: 'address', label: 'Address' },
      { key: 'website', label: 'Website', type: 'url' },
      { key: 'directorName', label: 'Director’s name' },
      { key: 'directorBio', label: 'Director’s bio', multiline: true },
      ...socialPlatforms.map(({ key, label }) => ({ key, label: label + ' URL', type: 'url' })),
    ],
  },
  { id: 'inquiries', label: 'Inquiries', singular: 'inquiry', fields: [] },
];

@Component({
  imports: [DatePipe],
  templateUrl: './admin.html',
  styleUrl: './admin.css',
})
export class AdminPage {
  private readonly router = inject(Router);
  private readonly socialLinks = inject(SocialLinks);
  protected readonly modules = modules;
  protected readonly current = signal(modules[0]);
  protected readonly managesRecords = computed(() => ['students', 'employees'].includes(this.current().id));
  protected readonly records = signal<SchoolRecord[]>([]);
  protected readonly busy = signal(false);
  protected readonly loaded = signal(false);
  protected readonly editing = signal(false);
  protected readonly feedback = signal('');
  protected readonly error = signal('');
  protected draft: SchoolRecord = {};

  constructor() {
    void this.open('students');
  }

  protected async open(id: Module): Promise<void> {
    this.current.set(modules.find(module => module.id === id)!);
    this.editing.set(false);
    this.feedback.set('');
    this.loaded.set(false);
    await this.run(async () => {
      const data = await this.request();
      if (id === 'profile') this.edit(data as SchoolRecord);
      else this.records.set(data as SchoolRecord[]);
      this.loaded.set(true);
    });
  }

  protected edit(record: SchoolRecord = {}): void {
    this.error.set('');
    this.feedback.set('');
    this.draft = { ...record };
    this.editing.set(true);
  }

  protected async save(): Promise<void> {
    const module = this.current().id;
    const id = this.draft['id'];
    await this.run(async () => {
      const saved = await this.request(module === 'profile' || id ? 'PUT' : 'POST', id, this.draft) as SchoolRecord;
      if (module === 'profile') {
        this.draft = { ...saved };
        this.socialLinks.setFromProfile(saved);
      } else {
        this.records.update(records => id
          ? records.map(record => record['id'] === id ? saved : record)
          : [...records, saved]);
        this.editing.set(false);
      }
      this.feedback.set(module === 'profile' ? 'School profile saved.' : 'Record saved.');
    });
  }

  protected async remove(record: SchoolRecord): Promise<void> {
    if (!window.confirm('Delete the record for ' + record['name'] + '?')) return;
    await this.run(async () => {
      const id = record['id'];
      await this.request('DELETE', id);
      this.records.update(records => records.filter(item => item['id'] !== id));
      if (this.draft['id'] === id) this.editing.set(false);
      this.feedback.set('Record deleted.');
    });
  }

  protected async signOut(): Promise<void> {
    await this.run(async () => {
      const response = await fetch('/api/admin/logout', { method: 'POST' });
      if (!response.ok || (await response.json()).signedIn !== false) {
        throw new Error('Could not sign out. Try again.');
      }
      await this.router.navigateByUrl('/admin/login', { replaceUrl: true });
    });
  }

  private async run(operation: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.feedback.set('');
    try {
      await operation();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      this.busy.set(false);
    }
  }

  private async request(method = 'GET', id?: string, body?: SchoolRecord): Promise<unknown> {
    const path = '/api/admin/' + this.current().id + (id ? '/' + encodeURIComponent(id) : '');
    const response = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.headers.get('Content-Type')?.includes('application/json')) {
      throw new Error('The admin API is unavailable. Start the site with npm start and try again.');
    }
    if (response.status === 401) {
      await this.router.navigateByUrl('/admin/login', { replaceUrl: true });
      throw new Error('Your admin session expired.');
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.message ?? 'The request failed.');
    return result;
  }
}
