<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Sessions are never deleted: each one ends with a reason, keeping the history (like authenticated_sessions).
        Schema::create('applicant_sessions', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('applicant_id')->constrained('applicants')->restrictOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->timestamp('verified_at');
            $table->timestamp('last_seen_at');
            $table->timestamp('expires_at');
            $table->timestamp('ended_at')->nullable();
            $table->string('end_reason', 32)->nullable();
            $table->index(['applicant_id', 'ended_at']);
        });
    }

    public function down(): void
    {
        if (DB::table('applicant_sessions')->exists()) {
            throw new RuntimeException('Cannot remove application session history. Restore a verified backup instead.');
        }
        Schema::dropIfExists('applicant_sessions');
    }
};
