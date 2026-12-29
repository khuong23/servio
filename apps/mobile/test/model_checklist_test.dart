import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pbl6_technician/core/api/api_exception.dart';
import 'package:pbl6_technician/features/session/session_models.dart';
import 'package:pbl6_technician/features/workspace/checklist_panel.dart';
import 'package:pbl6_technician/features/workspace/workspace_repository.dart';

import 'support/parts_fixture.dart' show usage;
import 'support/workspace_fixture.dart' show workOrder;

Future<Object?> readChecklist(String path, {bool editable = true}) async =>
    path.endsWith('/checklist')
    ? data(editable: editable)
    : {
        ...workOrder(),
        'currentAssignment': {
          'id': 'assignment',
          'technicianUserId': 'tech',
          'technicianId': 'profile',
          'status': 'ACCEPTED',
        },
      };

const user = SessionUser(
  id: 'tech',
  tenantId: 'tenant',
  email: 'tech@test.local',
  fullName: 'Tech',
);
Json data({bool editable = true, int version = 0}) => {
  'version': version,
  'canEdit': editable,
  'items': [
    {
      'id': 'filter',
      'title': 'Filter',
      'action': 'INSPECT',
      'instructions': 'Inspect filter',
      'required': true,
      'allowNotApplicable': true,
    },
  ],
  'results': <Json>[],
};
Widget app(WorkspaceRepository repo) => MaterialApp(
  home: Scaffold(
    body: SingleChildScrollView(
      child: ChecklistPanel(repo: repo, orderId: 'order'),
    ),
  ),
);
void main() {
  testWidgets(
    'replacement waits for warehouse handover and links the issued line',
    (tester) async {
      final checklist = data()..['maintenance'] = true;
      checklist['results'] = [
        {'itemId': 'filter', 'status': 'FAILED', 'note': 'Hỏng'},
      ];
      bool issued = false;
      Json? sent;
      final repo = WorkspaceRepository(
        (path) async {
          if (path.contains('part-requests')) return [];
          if (path.endsWith('/parts')) return issued ? [usage(1, 'order')] : [];
          return path.endsWith('/checklist')
              ? checklist
              : await readChecklist(path);
        },
        user,
        write: (path, body) async {
          sent = body;
          return {...data(version: 1), 'results': body['results']};
        },
      );
      await tester.pumpWidget(app(repo));
      await tester.pumpAndSettle();
      Future<void> tap(String label) async {
        final button = find.text(label);
        await tester.ensureVisible(button);
        await tester.pumpAndSettle();
        await tester.tap(button);
        await tester.pumpAndSettle();
      }

      await tap('Thay thế linh kiện');
      expect(find.text('Yêu cầu cấp phụ tùng'), findsOneWidget);
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Xác nhận kiểm tra lại đạt'),
            )
            .onPressed,
        isNull,
      );
      issued = true;
      await tap('Làm mới phụ tùng đã cấp');
      await tap('Dầu bảo trì 1');
      await tester.enterText(
        find.widgetWithText(TextField, 'Trước xử lý'),
        'Thiếu dầu',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Sau khi kiểm tra lại'),
        'Đủ dầu',
      );
      await tester.pumpAndSettle();
      await tap('Xác nhận kiểm tra lại đạt');
      expect(
        (sent!['results'] as List).single['correction']['usageId'],
        usage()['id'],
      );
    },
  );
  testWidgets('failed maintenance offers two fixes and records the recheck', (
    tester,
  ) async {
    final checklist = data()..['maintenance'] = true;
    checklist['results'] = [
      {'itemId': 'filter', 'status': 'FAILED', 'note': 'Bẩn'},
    ];
    Json? sent;
    final repo = WorkspaceRepository(
      (path) async =>
          path.endsWith('/checklist') ? checklist : await readChecklist(path),
      user,
      write: (path, body) async {
        sent = body;
        return {...data(version: 1), 'results': body['results']};
      },
    );
    await tester.pumpWidget(app(repo));
    await tester.pumpAndSettle();
    expect(find.text('Chưa thể khắc phục'), findsNothing);
    expect(find.text('Thay thế linh kiện'), findsOneWidget);
    final adjust = find.text('Vệ sinh, điều chỉnh');
    await tester.ensureVisible(adjust);
    await tester.pumpAndSettle();
    await tester.tap(adjust);
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Trước xử lý'),
      'Bám bụi',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Sau khi kiểm tra lại'),
      'Sạch',
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Xác nhận kiểm tra lại đạt'));
    await tester.pumpAndSettle();
    final r = (sent!['results'] as List).single;
    expect(r['status'], 'PASSED');
    expect(r['correction'], {
      'method': 'ADJUST',
      'before': 'Bám bụi',
      'after': 'Sạch',
    });
  });
  testWidgets(
    'maintenance cards wrap long text on narrow screens at large font size',
    (tester) async {
      tester.view.physicalSize = const Size(320, 680);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final checklist = data()..['maintenance'] = true;
      final item = (checklist['items'] as List).first;
      item['title'] = 'Kiểm tra đường thoát nước và vệ sinh dàn lạnh điều hòa';
      item['instructions'] = 'Rửa sạch lưới lọc. Kiểm tra lại tình trạng đường ống sau khi vệ sinh.';
      final repo = WorkspaceRepository(
        (path) async =>
            path.endsWith('/checklist') ? checklist : await readChecklist(path),
        user,
      );
      await tester.pumpWidget(
        MaterialApp(
          home: MediaQuery(
            data: const MediaQueryData(
              size: Size(320, 680),
              textScaler: TextScaler.linear(1.5),
            ),
            child: Scaffold(
              body: SingleChildScrollView(
                child: ChecklistPanel(repo: repo, orderId: 'order'),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(
        tester.getBottomLeft(find.text(item['title'])).dy,
        lessThan(tester.getTopLeft(find.text(item['instructions'])).dy),
      );
      expect(
        tester.getBottomLeft(find.text(item['instructions'])).dy,
        lessThan(tester.getTopLeft(find.text('Đạt')).dy),
      );
    },
  );

  testWidgets('maintenance measurements and failures need notes', (
    tester,
  ) async {
    final checklist = data()..['maintenance'] = true;
    (checklist['items'] as List).first['action'] = 'MEASURE';
    final repo = WorkspaceRepository(
      (path) async =>
          path.endsWith('/checklist') ? checklist : await readChecklist(path),
      user,
      write: (path, body) async {
        expect(path, endsWith('/checklist'));
        expect((body['results'] as List).single['status'], 'FAILED');
        return {...data(version: 1), 'results': body['results']};
      },
    );
    await tester.pumpWidget(app(repo));
    await tester.pumpAndSettle();
    for (final entry in {
      'Đạt': 'Nhập kết quả đo.',
      'Không đạt': 'Ghi rõ lý do không đạt.',
    }.entries) {
      await tester.ensureVisible(find.text(entry.key));
      await tester.pumpAndSettle();
      await tester.tap(find.text(entry.key).last);
      await tester.pumpAndSettle();
      expect(find.text(entry.value), findsOneWidget);
    }
    await tester.enterText(find.byType(TextFormField), '8 °C');
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Ghi rõ lý do không đạt.'), findsNothing);
    final save = find.byKey(const Key('checklist-save'));
    await tester.ensureVisible(save);
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(find.text('Đã lưu kết quả checklist lên máy chủ.'), findsOneWidget);
    expect(find.text('Không đạt'), findsOneWidget);
  });
  testWidgets(
    'conflict preserves edits and never displays success; reload confirms discard',
    (tester) async {
      var posts = 0;
      Json? sent;
      final repo = WorkspaceRepository(
        readChecklist,
        user,
        write: (path, body) async {
          posts++;
          sent = body;
          throw const ApiException('CHECKLIST_VERSION_CONFLICT', status: 409);
        },
      );
      await tester.pumpWidget(app(repo));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextFormField), 'Observed dirt');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const Key('checklist-save')));
      await tester.tap(find.byKey(const Key('checklist-save')));
      await tester.pumpAndSettle();
      expect(posts, 1);
      expect(sent?['expectedVersion'], 0);
      expect(find.byKey(const Key('checklist-error')), findsOneWidget);
      expect(find.text('Observed dirt'), findsOneWidget);
      await tester.ensureVisible(find.byKey(const Key('checklist-reload')));
      await tester.tap(find.byKey(const Key('checklist-reload')));
      await tester.pumpAndSettle();
      expect(
        find.text('Thay đổi chưa lưu sẽ được thay bằng kết quả trên máy chủ.'),
        findsOneWidget,
      );
      await tester.tap(find.text('Giữ thay đổi'));
      await tester.pumpAndSettle();
      expect(find.text('Observed dirt'), findsOneWidget);
      expect(posts, 1);
    },
  );
  testWidgets('displays localized Vietnamese labels for checklist actions', (
    tester,
  ) async {
    expect(checklistActionLabel('SAFETY_CHECK'), 'Kiểm tra an toàn');
    expect(checklistActionLabel('MEASURE'), 'Đo kiểm thông số');
    expect(checklistActionLabel('TIGHTEN'), 'Siết chặt / Gia cố');
    expect(checklistActionLabel('CALIBRATE'), 'Hiệu chuẩn');
    expect(checklistActionLabel('TEST'), 'Chạy thử');
    final repo = WorkspaceRepository(readChecklist, user);
    await tester.pumpWidget(app(repo));
    await tester.pumpAndSettle();
    expect(find.textContaining('Kiểm tra'), findsOneWidget);
    expect(find.text('Inspect filter'), findsOneWidget);
  });
  testWidgets('server edit permission disables controls and hides save', (
    tester,
  ) async {
    final repo = WorkspaceRepository(
      (path) => readChecklist(path, editable: false),
      user,
    );
    await tester.pumpWidget(app(repo));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('checklist-save')), findsNothing);
    expect(
      tester.widget<TextFormField>(find.byType(TextFormField)).enabled,
      false,
    );
  });
}
