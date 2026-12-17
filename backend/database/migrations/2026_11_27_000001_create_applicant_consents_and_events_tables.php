<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('applicant_consents', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('applicant_id')->constrained('applicants')->restrictOnDelete();
            $table->string('consent_key', 64);
            $table->string('version', 64);
            $table->timestamp('accepted_at');
            // The exact statement version accepted and, for statements about a document, the document version opened.
            // Null when the version is unknown (history, demo data).
            $table->foreignId('terms_version_id')->nullable()->constrained('terms_document_versions')->restrictOnDelete();
            $table->string('document_version', 64)->nullable();
            $table->foreignId('document_version_id')->nullable()->constrained('terms_document_versions')->restrictOnDelete();
            // Null means the signal was not collected for that consent (history or non-document keys).
            $table->boolean('document_opened')->nullable();
            $table->unsignedTinyInteger('document_max_scroll_percent')->nullable();

            $table->unique(['applicant_id', 'consent_key', 'version']);
        });

        Schema::create('applicant_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('applicant_id')->constrained('applicants')->restrictOnDelete();
            $table->string('event_key', 128);
            $table->string('event_type', 32);
            $table->string('step', 32)->nullable();
            $table->timestamp('occurred_at');
            $table->foreignUuid('actor_user_id')->nullable()->constrained('users')->restrictOnDelete();
            // Request that produced the event (IP, geolocation and device through visitor_observations).
            $table->foreignId('visitor_observation_id')->nullable()->constrained('visitor_observations')->restrictOnDelete();

            $table->unique(['applicant_id', 'event_key']);
            $table->index(['applicant_id', 'occurred_at']);
        });
    }

    public function down(): void
    {
        if (DB::table('applicant_events')->exists() || DB::table('applicant_consents')->exists()) {
            throw new RuntimeException('Cannot remove application audit history. Restore a verified backup instead.');
        }

        Schema::dropIfExists('applicant_events');
        Schema::dropIfExists('applicant_consents');
    }
};
