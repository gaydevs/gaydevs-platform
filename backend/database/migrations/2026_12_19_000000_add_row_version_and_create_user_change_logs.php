<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            // Incremented on every change made through the user change service (optimistic concurrency).
            $table->unsignedInteger('row_version')->default(1)->after('member_type');
        });

        Schema::create('user_change_logs', function (Blueprint $table): void {
            $table->id();
            // Changes made together in one request share the operation.
            $table->uuid('operation_id');
            $table->string('event_key', 128);
            $table->foreignUuid('user_id')->constrained('users')->restrictOnDelete();
            $table->foreignUuid('actor_user_id')->constrained('users')->restrictOnDelete();
            $table->string('field', 64);
            $table->json('old_value')->nullable();
            $table->json('new_value')->nullable();
            $table->string('reason', 255)->nullable();
            // Request that produced the change (IP, geolocation and device through visitor_observations).
            $table->foreignId('visitor_observation_id')->nullable()->constrained('visitor_observations')->restrictOnDelete();
            $table->timestamp('occurred_at');

            // One row per changed field; repeating the same event for the same field never duplicates it.
            $table->unique(['user_id', 'event_key', 'field']);
            $table->index(['user_id', 'occurred_at', 'id']);
            $table->index('operation_id');
        });
    }

    public function down(): void
    {
        if (DB::table('user_change_logs')->exists()) {
            throw new RuntimeException('Cannot remove user change history. Restore a verified backup instead.');
        }

        Schema::dropIfExists('user_change_logs');

        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('row_version');
        });
    }
};
