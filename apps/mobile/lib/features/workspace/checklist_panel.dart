import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../../core/api/api_exception.dart';
import 'workspace_repository.dart';
import 'workspace_store.dart';
import 'part_request_dialogs.dart';
import 'part_usage.dart';

String checklistActionLabel(Object? action) => switch (action) {
  'SAFETY_CHECK' => 'Kiểm tra an toàn',
  'INSPECT' => 'Kiểm tra',
  'MEASURE' => 'Đo kiểm thông số',
  'CLEAN' => 'Vệ sinh',
  'LUBRICATE' => 'Bôi trơn',
  'TIGHTEN' => 'Siết chặt / Gia cố',
  'ADJUST' => 'Hiệu chỉnh',
  'CALIBRATE' => 'Hiệu chuẩn',
  'REPLACE' => 'Thay thế',
  'TEST' => 'Chạy thử',
  _ => action?.toString() ?? '',
};

/// Immutable instructions, versioned results and a separate local draft.
class ChecklistPanel extends StatefulWidget {
  const ChecklistPanel({
    super.key,
    required this.repo,
    required this.orderId,
    this.order,
    this.onSaved,
    this.onChanged,
  });
  final WorkspaceRepository repo;
  final String orderId;
  final WorkOrder? order;
  final VoidCallback? onSaved, onChanged;
  @override
  State<ChecklistPanel> createState() => ChecklistPanelState();
}

class ChecklistPanelState extends State<ChecklistPanel>
    with WidgetsBindingObserver {
  Json? _data;
  WorkOrder? _order;
  List<Json> _results = [];
  String? _assignmentId, _error, _notice;
  int _baseVersion = 0, _epoch = 0;
  bool _busy = false, _dirty = false, _conflict = false;
  Timer? _autosave;
  String _localId = localOperationId();
  bool get busy => _busy;
  bool get dirty => _dirty;
  bool get needsCorrection =>
      _maintenance && _results.any((r) => r['status'] == 'FAILED');
  bool get pending => widget.repo.pendingChecklists.containsKey(widget.orderId);
  Json? get _pending => widget.repo.pendingChecklists[widget.orderId];
  WorkOrder? get _current => _order ?? widget.order;
  String? get _currentAssignment =>
      nested(_current?.data ?? {}, 'currentAssignment')['id'] as String?;
  bool get _sameAssignment =>
      _assignmentId != null && _assignmentId == _currentAssignment;
  bool get _editable =>
      _data?['canEdit'] == true &&
      _sameAssignment &&
      (_current?.currentFor(widget.repo.user.id) ?? false) &&
      !(_current?.terminal ?? true);
  bool get _maintenance =>
      _data?['maintenance'] == true || _current?.data['type'] == 'MAINTENANCE';
  String? _noteError(Json item) {
    final result = _result(item['id'] as String);
    if ((result['note'] as String).trim().isNotEmpty) return null;
    return switch (result['status']) {
      'FAILED' => 'Ghi rõ lý do không đạt.',
      'PASSED' when item['action'] == 'MEASURE' => 'Nhập kết quả đo.',
      'NOT_APPLICABLE' => 'Ghi lý do không áp dụng.',
      _ => null,
    };
  }

  bool get _canSave =>
      _editable &&
      rows(_data!['items']).every((i) => _noteError(i) == null) &&
      !_busy &&
      !_conflict &&
      !pending;
  bool get _fenced =>
      _pending != null &&
      ((_data?['version'] as int? ?? -1) >
              (_pending!['expectedVersion'] as int) ||
          !_sameAssignment ||
          (_current?.terminal ?? false));

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(_load());
  }

  void _changed() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.onChanged?.call();
    });
  }

  @override
  void didUpdateWidget(ChecklistPanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.order != null && !identical(oldWidget.order, widget.order)) {
      _order = widget.order;
      _changed();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused) {
      unawaited(_persistSafely());
    } else if (state == AppLifecycleState.resumed && !_busy) {
      unawaited(_refreshAuthority());
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _autosave?.cancel();
    if (_dirty) unawaited(_persistSafely());
    _epoch++;
    super.dispose();
  }

  Json _draft() => {
    'localId': _localId,
    'assignmentId': _assignmentId,
    'version': _baseVersion,
    'results': _results.map((r) => Map<String, dynamic>.from(r)).toList(),
  };
  Future<void> _persist() async {
    _autosave?.cancel();
    if (_dirty) {
      await widget.repo.records.put(widget.orderId, 'checklistDraft', _draft());
    }
  }

  Future<void> _persistSafely() async {
    try {
      await _persist();
    } catch (e) {
      if (mounted) setState(() => _error = _message(e));
    }
  }

  String _message(Object e) => e is ApiException
      ? e.userMessage
      : 'Không lưu được dữ liệu. Hãy thử lại.';

  void _validate(Json data) {
    rows(data['items']);
    rows(data['results']);
    if (data['version'] is! int || data['canEdit'] is! bool) {
      throw const ApiException('INVALID_RESPONSE');
    }
  }

  List<Json> _localResults(Object? value) {
    final results = rows(value);
    for (final result in results) {
      if (result['itemId'] is! String ||
          result['note'] is! String ||
          ![
            'NOT_DONE',
            'DONE',
            'PASSED',
            'FAILED',
            'NOT_APPLICABLE',
          ].contains(result['status'])) {
        throw const ApiException('WORKSPACE_STORAGE_FAILED');
      }
    }
    return results;
  }

  bool _equal(List<Json> a, List<Json> b) {
    List<Json> normalize(List<Json> values) =>
        values
            .map(
              (r) => <String, dynamic>{
                'itemId': r['itemId'],
                'status': r['status'],
                'note': r['note'],
                if (r['correction'] case final Map fix)
                  'correction': [
                    fix['method'],
                    fix['before'],
                    fix['after'],
                    fix['usageId'],
                  ],
              },
            )
            .toList()
          ..sort((x, y) => '${x['itemId']}'.compareTo('${y['itemId']}'));
    return jsonEncode(normalize(a)) == jsonEncode(normalize(b));
  }

  Future<void> _load() async {
    final epoch = ++_epoch;
    setState(() {
      _busy = true;
      _error = null;
    });
    _changed();
    try {
      await widget.repo.restoreLocal(widget.orderId);
      final order = await widget.repo.order(widget.orderId);
      final data = await widget.repo.get(
        '${WorkspaceRepository.wo}/work-orders/${widget.orderId}/checklist',
      );
      _validate(data);
      final draft = await widget.repo.records.get(
        widget.orderId,
        'checklistDraft',
      );
      final pending = _pending;
      if (!mounted || epoch != _epoch) return;
      _order = order;
      _data = data;
      if (draft != null) {
        if (draft['assignmentId'] is! String || draft['version'] is! int) {
          throw const ApiException('WORKSPACE_STORAGE_FAILED');
        }
        _results = _localResults(draft['results']);
        _localId = draft['localId'] as String? ?? localOperationId();
        _assignmentId = draft['assignmentId'] as String;
        _baseVersion = draft['version'] as int;
        _dirty = true;
        _notice =
            'Đã khôi phục bản nháp cục bộ. Chưa gửi thay đổi lên máy chủ.';
      } else if (pending != null) {
        _results = _localResults(pending['results']);
        _assignmentId = pending['assignmentId'] as String;
        _baseVersion = pending['expectedVersion'] as int;
        _dirty = true;
      } else {
        _results = rows(data['results']);
        _assignmentId =
            nested(order.data, 'currentAssignment')['id'] as String?;
        _baseVersion = data['version'] as int;
        _dirty = false;
      }
      _conflict =
          _dirty && (_baseVersion != data['version'] || !_sameAssignment);
      await _reconcile(data);
    } catch (e) {
      if (mounted && epoch == _epoch) setState(() => _error = _message(e));
    } finally {
      if (mounted && epoch == _epoch) {
        setState(() => _busy = false);
        _changed();
      }
    }
  }

  Future<void> _reconcile(Json data) async {
    final attempt = _pending;
    if (attempt == null) return;
    final version = data['version'] as int;
    if (version > (attempt['expectedVersion'] as int)) {
      final matched = _equal(rows(data['results']), rows(attempt['results']));
      await _clearIntent(attempt);
      if (matched && _equal(_results, rows(attempt['results']))) {
        await widget.repo.records.removeIf(
          widget.orderId,
          'checklistDraft',
          'localId',
          _localId,
        );
        _results = rows(data['results']);
        _baseVersion = version;
        _dirty = false;
        _conflict = false;
        _notice = 'Kết quả checklist đã có trên máy chủ. Không gửi lại.';
        widget.onSaved?.call();
      } else {
        _conflict = true;
        _notice = 'Máy chủ có kết quả khác. Bản nháp được giữ để đối chiếu; tải lại trước khi sửa tiếp.';
      }
    } else {
      _notice = 'Lần lưu trước chưa rõ kết quả. Kiểm tra máy chủ hoặc thử lại đúng lần lưu cũ; không tạo nội dung mới.';
    }
  }

  Future<void> _clearIntent(Json attempt) async {
    await widget.repo.records.removeIf(
      widget.orderId,
      'pendingChecklist',
      'operationId',
      attempt['operationId'],
    );
    if (_pending?['operationId'] == attempt['operationId']) {
      widget.repo.pendingChecklists.remove(widget.orderId);
    }
  }

  Future<void> _refreshAuthority() async {
    if (_busy) return;
    try {
      await _persist();
    } catch (e) {
      if (mounted) setState(() => _error = _message(e));
      return;
    }
    await _load();
  }

  Json _result(String id) => _results.firstWhere(
    (r) => r['itemId'] == id,
    orElse: () => {'itemId': id, 'status': 'NOT_DONE', 'note': ''},
  );
  void _update(String id, String key, dynamic value) {
    setState(() {
      _localId = localOperationId();
      final next = Map<String, dynamic>.from(_result(id))..[key] = value;
      if (key == 'correction') next['status'] = 'PASSED';
      if (key == 'status') next.remove('correction');
      _results = [..._results.where((r) => r['itemId'] != id), next];
      _dirty = true;
    });
    _autosave?.cancel();
    _autosave = Timer(
      const Duration(milliseconds: 250),
      () => unawaited(_persistSafely()),
    );
    _changed();
  }

  Widget _remedy(Json item, bool editable) {
    final id = item['id'] as String;
    final r = _result(id);
    final fix = r['correction'] as Map?;
    if (fix != null) {
      return ListTile(
        contentPadding: EdgeInsets.zero,
        leading: const Icon(Icons.check_circle, color: Colors.teal),
        title: Text(
          fix['method'] == 'ADJUST'
              ? 'Đã vệ sinh, điều chỉnh'
              : 'Đã thay phụ tùng · Miễn phí',
        ),
        subtitle: Text(
          "${fix['part'] ?? ''}\n${fix['before']} → ${fix['after']}".trim(),
        ),
        trailing: editable
            ? IconButton(
                tooltip: 'Kiểm tra lại',
                icon: const Icon(Icons.edit),
                onPressed: () => _update(id, 'status', 'FAILED'),
              )
            : null,
      );
    }
    if (r['status'] != 'FAILED' || !editable) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text('Phương án xử lý · Không thu phí'),
        OutlinedButton.icon(
          icon: const Icon(Icons.tune),
          label: const Text('Vệ sinh, điều chỉnh'),
          onPressed: () => _correct(item, false),
        ),
        FilledButton.icon(
          icon: const Icon(Icons.build_outlined),
          label: const Text('Thay thế linh kiện'),
          onPressed: () => _correct(item, true),
        ),
      ],
    );
  }

  Future<void> _correct(Json item, bool replace) async {
    final id = item['id'] as String;
    if (_dirty && !_canSave) {
      setState(
        () =>
            _error = 'Bổ sung ghi chú bắt buộc trên checklist trước khi xử lý.',
      );
      return;
    }
    if (_noteError(item) != null ||
        (_dirty && !await save()) ||
        !mounted ||
        !_editable) {
      return;
    }
    final fix = await showModalBottomSheet<Json>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _CorrectionSheet(
        repo: widget.repo,
        orderId: widget.orderId,
        replace: replace,
        title: item['title'] as String,
        used: _results
            .map((r) => r['correction']?['usageId'])
            .whereType<String>()
            .toSet(),
      ),
    );
    if (!mounted || fix == null || !_editable) return;
    _update(id, 'correction', fix);
    await save();
  }

  Future<bool> save({bool retry = false}) async {
    if ((!retry && !_canSave) ||
        _busy ||
        (retry && (!_editable || _pending == null || _fenced))) {
      return false;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    _changed();
    var dispatched = false;
    Json? dispatchedAttempt;
    try {
      await _persist();
      final fresh = await widget.repo.order(widget.orderId);
      final latest = await widget.repo.get(
        '${WorkspaceRepository.wo}/work-orders/${widget.orderId}/checklist',
      );
      _validate(latest);
      _order = fresh;
      _data = latest;
      if (retry &&
          (latest['version'] as int) > (_pending!['expectedVersion'] as int)) {
        await _reconcile(latest);
        return !pending && !_dirty;
      }
      if (!_editable || (!retry && latest['version'] != _baseVersion)) {
        _conflict = true;
        throw const ApiException('CHECKLIST_VERSION_CONFLICT', status: 409);
      }
      final attempt = retry
          ? _pending!
          : <String, dynamic>{
              'assignmentId': _assignmentId,
              'operationId': localOperationId(),
              'expectedVersion': _baseVersion,
              'results': _results
                  .map((r) => Map<String, dynamic>.from(r))
                  .toList(),
            };
      await widget.repo.records.put(
        widget.orderId,
        'pendingChecklist',
        attempt,
      );
      widget.repo.pendingChecklists[widget.orderId] = attempt;
      dispatchedAttempt = attempt;
      dispatched = true;
      final response = object(
        await widget.repo.post(widget.orderId, 'checklist', {
          'expectedVersion': attempt['expectedVersion'],
          'results': attempt['results'],
        }),
      );
      _validate(response);
      if ((response['version'] as int) <= (attempt['expectedVersion'] as int) ||
          !_equal(rows(response['results']), rows(attempt['results']))) {
        throw const ApiException('INVALID_RESPONSE');
      }
      await _clearIntent(attempt);
      await widget.repo.records.removeIf(
        widget.orderId,
        'checklistDraft',
        'localId',
        _localId,
      );
      if (!mounted) return true;
      setState(() {
        _data = {...response, 'maintenance': _maintenance};
        _results = rows(response['results']);
        _baseVersion = response['version'] as int;
        _dirty = false;
        _conflict = false;
        _notice = 'Đã lưu kết quả checklist lên máy chủ.';
      });
      widget.onSaved?.call();
      return true;
    } catch (e) {
      if (dispatched &&
          e is ApiException &&
          e.status != null &&
          e.status! >= 400 &&
          e.status! < 500) {
        try {
          if (dispatchedAttempt != null) await _clearIntent(dispatchedAttempt);
        } catch (_) {
          /* Keep uncertainty until storage can acknowledge its removal. */
        }
        if (e.status == 409) _conflict = true;
      }
      if (mounted) {
        setState(() => _error = '${_message(e)} Bản nháp vẫn được giữ.');
      }
      return false;
    } finally {
      if (mounted) {
        setState(() => _busy = false);
        _changed();
      }
    }
  }

  Future<bool> _discard() async {
    if (pending && !_fenced) return false;
    try {
      _autosave?.cancel();
      await widget.repo.records.put(widget.orderId, 'checklistDraft', null);
      if (pending) {
        if (_pending != null) await _clearIntent(_pending!);
      }
      if (mounted) setState(() => _dirty = false);
      _changed();
      return true;
    } catch (e) {
      if (mounted) setState(() => _error = _message(e));
      return false;
    }
  }

  Future<bool> prepareLeave() async {
    if (_busy) return false;
    if (!_dirty && !pending) return true;
    final choice = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Rời checklist đang nhập?'),
        content: const Text(
          'Bạn có thể lưu nháp trên máy hoặc lưu kết quả lên máy chủ trước khi rời.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Tiếp tục nhập'),
          ),
          if (!pending || _fenced)
            TextButton(
              onPressed: () => Navigator.pop(context, 'discard'),
              child: const Text('Bỏ thay đổi'),
            ),
          TextButton(
            onPressed: () => Navigator.pop(context, 'local'),
            child: const Text('Lưu nháp và rời'),
          ),
          if (_canSave)
            FilledButton(
              onPressed: () => Navigator.pop(context, 'server'),
              child: const Text('Lưu lên máy chủ và rời'),
            ),
        ],
      ),
    );
    if (!mounted) return false;
    if (choice == 'discard') return _discard();
    if (choice == 'server') return save();
    if (choice == 'local') {
      try {
        await _persist();
        return true;
      } catch (e) {
        if (mounted) setState(() => _error = _message(e));
      }
    }
    return false;
  }

  Future<void> _reload() async {
    if (pending && !_fenced) {
      await _refreshAuthority();
      return;
    }
    if (_dirty) {
      final discard = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Tải lại kết quả?'),
          content: const Text(
            'Thay đổi chưa lưu sẽ được thay bằng kết quả trên máy chủ.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Giữ thay đổi'),
            ),
            TextButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Tải lại'),
            ),
          ],
        ),
      );
      if (discard != true || !mounted || !await _discard()) return;
    }
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final items = _data == null ? <Json>[] : rows(_data!['items']);
    final required = items.where((i) => i['required'] == true).toList();
    final done = required.where((i) {
      final r = _result(i['id'] as String);
      return (['DONE', 'PASSED'].contains(r['status']) &&
              _noteError(i) == null) ||
          r['status'] == 'NOT_APPLICABLE' &&
              i['allowNotApplicable'] == true &&
              '${r['note']}'.trim().isNotEmpty;
    }).length;
    final editable = _editable && !_busy && !_conflict && !pending;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Checklist thực hiện',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            if (_busy) const LinearProgressIndicator(),
            if (_error != null)
              Text(
                _error!,
                key: const Key('checklist-error'),
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            if (_notice != null) Text(_notice!),
            if (_data != null && items.isEmpty)
              const Text('Công việc này không có checklist bắt buộc.'),
            if (items.isNotEmpty)
              Text(
                '$done/${required.length} mục bắt buộc đã hoàn tất',
                key: const Key('checklist-progress'),
              ),
            if (_dirty)
              const Text(
                'Có thay đổi trong bản nháp cục bộ; chưa xác nhận lưu trên máy chủ.',
              ),
            if (_dirty && !_sameAssignment)
              const Text(
                'Phân công đã thay đổi. Bản nháp cũ chỉ để đối chiếu, không gửi cho phân công mới.',
              ),
            if (_conflict)
              const Text(
                'Checklist đã thay đổi. Giữ bản nháp để đối chiếu hoặc tải lại kết quả máy chủ trước khi sửa tiếp.',
              ),
            if (required.isNotEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: LinearProgressIndicator(
                  value: done / required.length,
                  borderRadius: BorderRadius.circular(8),
                ),
              ),
            for (final (index, item) in items.indexed)
              Container(
                margin: const EdgeInsets.only(bottom: 14),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: Theme.of(context).colorScheme.outlineVariant,
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      '${index + 1} · ${checklistActionLabel(item["action"])}${item["required"] == true ? " · Bắt buộc" : ""}',
                      style: Theme.of(context).textTheme.labelMedium?.copyWith(
                        color: Theme.of(context).colorScheme.primary,
                        height: 1.5,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      item['title'] as String,
                      style: Theme.of(context).textTheme.titleMedium
                          ?.copyWith(height: 1.4, fontWeight: FontWeight.w600),
                    ),
                    if ((item['instructions'] ?? '')
                        .toString()
                        .trim()
                        .isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(
                        item['instructions'].toString(),
                        style: Theme.of(context).textTheme.bodyMedium
                            ?.copyWith(height: 1.5),
                      ),
                    ],
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        for (final entry in {
                          'NOT_DONE': 'Chưa thực hiện',
                          if (_maintenance) ...{
                            'PASSED': 'Đạt',
                            'FAILED': 'Không đạt',
                          },
                          if (!_maintenance ||
                              _result(item['id'] as String)['status'] == 'DONE')
                            'DONE': 'Đã thực hiện',
                          if (item['allowNotApplicable'] == true)
                            'NOT_APPLICABLE': 'Không áp dụng',
                        }.entries)
                          ChoiceChip(
                            label: Text(entry.value),
                            selected:
                                _result(item['id'] as String)['status'] ==
                                entry.key,
                            selectedColor: entry.key == 'FAILED'
                                ? Theme.of(context).colorScheme.errorContainer
                                : null,
                            onSelected:
                                editable &&
                                    (_result(
                                              item['id'] as String,
                                            )['correction'] ==
                                            null &&
                                        (_result(
                                                  item['id'] as String,
                                                )['status'] !=
                                                'FAILED' ||
                                            entry.key == 'FAILED'))
                                ? (v) {
                                    if (v) {
                                      _update(
                                        item['id'] as String,
                                        'status',
                                        entry.key,
                                      );
                                    }
                                  }
                                : null,
                          ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      key: ValueKey('$_baseVersion:${item['id']}:note'),
                      initialValue:
                          _result(item['id'] as String)['note'] as String,
                      minLines: 1,
                      maxLines: 4,
                      maxLength: 2000,
                      enabled: editable,
                      decoration: InputDecoration(
                        errorMaxLines: 4,
                        errorText: _noteError(item),
                        labelText: _maintenance
                            ? 'Ghi chú / kết quả đo'
                            : 'Ghi chú / lý do',
                      ),
                      onChanged: (v) =>
                          _update(item['id'] as String, 'note', v),
                    ),
                    if (_maintenance) _remedy(item, editable),
                  ],
                ),
              ),
            if (items.isNotEmpty && _editable && !pending)
              FilledButton(
                key: const Key('checklist-save'),
                onPressed: _canSave && _dirty ? () => unawaited(save()) : null,
                child: const Text('Lưu kết quả checklist'),
              ),
            if (pending && _editable && !_fenced)
              OutlinedButton(
                key: const Key('checklist-retry'),
                onPressed: _busy ? null : () => unawaited(save(retry: true)),
                child: const Text('Thử lại đúng lần lưu cũ'),
              ),
            TextButton(
              key: const Key('checklist-reload'),
              onPressed: _busy ? null : _reload,
              child: Text(
                pending
                    ? 'Kiểm tra kết quả từ máy chủ'
                    : 'Tải lại kết quả từ máy chủ',
              ),
            ),
            if (items.isNotEmpty)
              const Text(
                'Lưu đầy đủ các mục bắt buộc trước khi gửi báo cáo. Checklist không tự xuất phụ tùng.',
              ),
          ],
        ),
      ),
    );
  }
}

class _CorrectionSheet extends StatefulWidget {
  const _CorrectionSheet({
    required this.repo,
    required this.orderId,
    required this.title,
    required this.replace,
    required this.used,
  });
  final WorkspaceRepository repo;
  final String orderId, title;
  final bool replace;
  final Set<String> used;
  @override
  State<_CorrectionSheet> createState() => _CorrectionSheetState();
}

class _CorrectionSheetState extends State<_CorrectionSheet> {
  String before = '', after = '';
  PartUsage? selected;
  List<PartUsage>? parts;
  bool failed = false, sent = false;
  String get reason => 'Bảo trì · ${widget.title}';
  @override
  void initState() {
    super.initState();
    if (widget.replace) unawaited(load());
  }

  Future<void> load() async {
    setState(() {
      parts = null;
      selected = null;
      failed = false;
    });
    try {
      final requests = await widget.repo.listPartRequests(widget.orderId);
      final list = await widget.repo.workOrderParts(widget.orderId);
      sent = requests.any(
        (r) =>
            r.status == 'OPEN' &&
            r.reason == reason &&
            r.fulfillmentStatus != 'FULLY_ISSUED',
      );
      if (mounted) {
        setState(
          () => parts = list
              .where(
                (p) =>
                    p.outstanding.positive &&
                    p.name != null &&
                    !widget.used.contains(p.id),
              )
              .toList(),
        );
      }
    } catch (_) {
      if (mounted) setState(() => failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ready = !widget.replace || selected != null;
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(
        20,
        20,
        20,
        24 + MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(widget.title, style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          const Text(
            'Kết quả trước và sau xử lý sẽ hiển thị cho khách hàng. Ghi cả đơn vị khi có số đo.',
          ),
          TextField(
            maxLength: 200,
            decoration: const InputDecoration(labelText: 'Trước xử lý'),
            onChanged: (v) => setState(() => before = v.trim()),
          ),
          if (widget.replace) ...[
            const Text(
              'Chọn đúng lần bàn giao đã sử dụng toàn bộ cho hạng mục này.',
            ),
            if (failed)
              const Text('Không tải được phụ tùng đã cấp.')
            else if (parts == null)
              const LinearProgressIndicator()
            else if (parts!.isEmpty)
              const Text('Chưa có linh kiện đã bàn giao để chọn.'),
            for (final p in parts ?? <PartUsage>[])
              ListTile(
                title: Text(p.name!),
                subtitle: Text(
                  '${p.sku} · ${p.outstanding.value} ${p.unit ?? ""}',
                ),
                trailing: Icon(
                  selected == p ? Icons.check_circle : Icons.circle_outlined,
                ),
                onTap: () => setState(() => selected = p),
              ),
            if (sent)
              const Text(
                'Đã gửi phiếu. Chờ kho bàn giao rồi làm mới danh sách.',
              )
            else if (parts != null)
              OutlinedButton(
                onPressed: () => CreatePartRequestSheet.show(
                  context,
                  repo: widget.repo,
                  workOrderId: widget.orderId,
                  initialReason: reason,
                  onCreated: () {
                    if (mounted) setState(() => sent = true);
                  },
                ),
                child: const Text('Yêu cầu cấp phụ tùng'),
              ),
            TextButton(
              onPressed: parts != null || failed ? load : null,
              child: const Text('Làm mới phụ tùng đã cấp'),
            ),
          ],
          TextField(
            enabled: ready,
            maxLength: 200,
            decoration: const InputDecoration(
              labelText: 'Sau khi kiểm tra lại',
            ),
            onChanged: (v) => setState(() => after = v.trim()),
          ),
          FilledButton(
            onPressed: ready && before.isNotEmpty && after.isNotEmpty
                ? () => Navigator.pop(context, <String, dynamic>{
                    'method': widget.replace ? 'REPLACE' : 'ADJUST',
                    'before': before,
                    'after': after,
                    if (selected != null) 'usageId': selected!.id,
                  })
                : null,
            child: const Text('Xác nhận kiểm tra lại đạt'),
          ),
        ],
      ),
    );
  }
}
