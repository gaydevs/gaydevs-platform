<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Null means the signal was not collected for that consent (history or non-document keys).
        Schema::table('applicant_consents', function (Blueprint $table): void {
            $table->string('document_version', 64)->nullable();
            $table->boolean('document_opened')->nullable();
            $table->unsignedTinyInteger('document_max_scroll_percent')->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('applicant_consents')->where(fn ($query) => $query->whereNotNull('document_opened')
            ->orWhereNotNull('document_max_scroll_percent'))->exists()) {
            throw new RuntimeException('Cannot remove recorded document signals. Restore a verified backup instead.');
        }

        Schema::table('applicant_consents', function (Blueprint $table): void {
            $table->dropColumn(['document_version', 'document_opened', 'document_max_scroll_percent']);
        });
    }
};
